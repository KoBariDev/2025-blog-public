/**
 * 抓取音乐歌单静态快照到 public/music.json
 * 用法：node scripts/fetch-music.mjs
 * 逐个歌单慢速拉（间隔 1.5s，避免触发 API 限速）；失败的歌单保留旧快照里的数据。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://music.kobari.de5.net/api'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'music.json')

const PLAYLISTS = [
	{ id: '10116198879', name: '我的喜欢' },
	{ id: '7039749142', name: '周杰伦', server: 'tencent' },
	{ id: '7559655733', name: '王力宏', server: 'tencent' },
	{ id: '17966019560', name: '告五人' },
	{ id: '18378675150', name: '邓紫棋' },
	{ id: '17957136689', name: '林俊杰' },
	{ id: '17959800111', name: '宇多田光' },
	{ id: '17957661244', name: '孙燕姿' },
	{ id: '17957179525', name: 'LiSA' },
	{ id: '17965996101', name: '陈奕迅' },
	{ id: '17965997027', name: '薛之谦' },
	{ id: '17966068374', name: '李荣浩' },
	{ id: '17966003938', name: '毛不易' },
	{ id: '18057106567', name: '汪苏泷' },
	{ id: '18056988299', name: '许嵩' }
]

const sleep = ms => new Promise(r => setTimeout(r, ms))

let old = { playlists: {} }
try {
	old = JSON.parse(await readFile(OUT, 'utf8'))
} catch {}

const playlists = {}
for (const pl of PLAYLISTS) {
	try {
		const res = await fetch(`${API}?server=${pl.server ?? 'netease'}&type=playlist&id=${pl.id}`)
		if (!res.ok) throw new Error(String(res.status))
		const data = await res.json()
		const songs = (Array.isArray(data) ? data : []).map(s => ({
			title: s.title,
			artist: s.author,
			cover: s.pic?.replace(/^http:\/\//, 'https://') ?? '',
			// QQ 占位 url 内嵌 authst，不能存入公开快照；只存 songmid，播放前现取
			url: s.songmid ? '' : s.url,
			lrc: s.lrc,
			...(s.songmid ? { songmid: s.songmid } : {})
		}))
		playlists[pl.id] = songs
		console.log(`${pl.name}: ${songs.length} 首`)
	} catch (e) {
		playlists[pl.id] = old.playlists?.[pl.id] ?? []
		console.warn(`${pl.name}: 抓取失败(${e.message})，保留旧快照 ${playlists[pl.id].length} 首`)
	}
	await sleep(1500)
}

await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), playlists }))
const total = Object.values(playlists).reduce((n, s) => n + s.length, 0)
console.log(`已写入 public/music.json，共 ${total} 首（去重前）`)
