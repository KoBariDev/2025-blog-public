/**
 * 抓取音乐歌单静态快照到 public/music.json
 * 用法：pnpm fetch:music 手动跑；prebuild/prebuild:cf 挂构建，部署时自动抓，
 * 新歌随构建追加进快照（快照本身不回写仓库，下次构建重新抓）。
 * 按 src/config/site-content.json 的 music 配置逐个歌单慢速拉
 * （单线程顺序、间隔 1.5s，避免触发 API 限速）；失败的歌单保留旧快照数据。
 * 内容与旧快照相同则不写文件。任何失败都不阻断构建：保留旧快照、exit 0。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'music.json')
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
	const config = JSON.parse(await readFile(join(ROOT, 'src', 'config', 'site-content.json'), 'utf8'))
	const API = config.music?.api || 'https://music.kobari.de5.net/api'
	const playlists = (config.music?.playlists || []).filter(pl => pl.id && pl.id !== 'all')

	let old = { playlists: {} }
	try {
		old = JSON.parse(await readFile(OUT, 'utf8'))
	} catch {}

	console.log(`[fetch:music] 开始抓取 ${playlists.length} 个歌单（${API}）`)
	const next = {}
	const updated = []
	for (const pl of playlists) {
		try {
			const res = await fetch(`${API}?server=${pl.server ?? 'netease'}&type=playlist&id=${pl.id}`, {
				signal: AbortSignal.timeout(15000)
			})
			if (!res.ok) throw new Error(String(res.status))
			const data = await res.json()
			if (!Array.isArray(data) || data.length === 0) throw new Error('空响应')
			next[pl.id] = data.map(s => ({
				title: s.title,
				artist: s.author,
				// 网易封面 CDN 主机 p1-p4 随机返回，统一成 p1，避免每次抓取误报更新
				cover: s.pic?.replace(/^http:\/\//, 'https://').replace(/\/\/p[1-4]\.music\.126\.net\//, '//p1.music.126.net/') ?? '',
				// QQ 占位 url 内嵌 authst 凭证，不能存入公开快照；只存 songmid，播放前现取
				url: s.songmid ? '' : s.url,
				lrc: s.lrc,
				...(s.songmid ? { songmid: s.songmid } : {})
			}))
			const changed = JSON.stringify(next[pl.id]) !== JSON.stringify(old.playlists?.[pl.id] ?? [])
			if (changed) updated.push(`${pl.name}(${old.playlists?.[pl.id]?.length ?? 0}→${next[pl.id].length})`)
			console.log(`[fetch:music] ${pl.name}: ${next[pl.id].length} 首${changed ? '（有更新）' : ''}`)
		} catch (e) {
			// 旧快照也没有就不写空数组，运行时按未缓存处理、打开页面再重试
			if (old.playlists?.[pl.id]) next[pl.id] = old.playlists[pl.id]
			console.warn(`[fetch:music] ${pl.name}: 抓取失败(${e.message})，保留旧快照 ${next[pl.id]?.length ?? 0} 首`)
		}
		await sleep(1500)
	}

	if (JSON.stringify(next) === JSON.stringify(old.playlists ?? {})) {
		console.log('[fetch:music] 歌单无更新，music.json 未改动')
		return
	}
	await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), playlists: next }))
	const total = Object.values(next).reduce((n, s) => n + s.length, 0)
	console.log(`[fetch:music] 已更新 public/music.json（更新歌单：${updated.join('、') || '无'}），共 ${total} 首（去重前）`)
}

try {
	await main()
} catch (e) {
	// 挂在 prebuild 上：抓取任何失败都不能阻断部署，保留旧快照继续构建
	console.warn(`[fetch:music] 抓取失败(${e.message})，保留旧快照，继续构建`)
}
