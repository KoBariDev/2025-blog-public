import fs from 'node:fs'
import path from 'node:path'

import siteContent from '@/config/site-content.json'
import blogIndex from '@/../public/blogs/index.json'
import type { BlogIndexItem } from '@/app/blog/types'
import { buildRssHtmlPage } from '@/lib/rss-page'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://blog.131714.xyz'
const FEED_PATH = '/rss.xml'
const SITE_ORIGIN = SITE_URL.replace(/\/$/, '')
const FEED_URL = `${SITE_ORIGIN}${FEED_PATH}`
const PUBLIC_DIR = path.join(process.cwd(), 'public')

const blogs = blogIndex as BlogIndexItem[]

const escapeXml = (value: string): string =>
	value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

const wrapCdata = (value: string): string => `<![CDATA[${value}]]>`

const getExtension = (input: string): string | undefined => {
	const clean = input.split(/[?#]/)[0]
	return clean.split('.').pop()?.toLowerCase()
}

const getMimeTypeFromUrl = (url?: string): string | null => {
	if (!url) return null
	const ext = getExtension(url)
	if (!ext) return null
	if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
	if (ext === 'png') return 'image/png'
	if (ext === 'gif') return 'image/gif'
	if (ext === 'webp') return 'image/webp'
	if (ext === 'svg') return 'image/svg+xml'
	return null
}

const buildEnclosure = (cover?: string): string | null => {
	if (!cover) return null
	const absoluteUrl = /^https?:\/\//.test(cover) ? cover : `${SITE_ORIGIN}${cover}`
	const type = getMimeTypeFromUrl(absoluteUrl)
	if (!type) return null

	let length: number | null = null

	if (!/^https?:\/\//.test(cover)) {
		const filePath = path.join(PUBLIC_DIR, cover.replace(/^\/+/, ''))
		try {
			const stat = fs.statSync(filePath)
			if (stat.isFile()) {
				length = stat.size
			}
		} catch {
			length = null
		}
	}

	if (length === null) {
		return null
	}

	return `<enclosure url="${escapeXml(absoluteUrl)}" type="${type}" length="${length}" />`
}

const serializeItem = (item: BlogIndexItem): string => {
	const link = `${SITE_ORIGIN}/blog/${item.slug}`
	const title = escapeXml(item.title || item.slug)
	const description = wrapCdata(item.summary || '')
	const pubDate = new Date(item.date).toUTCString()
	const categories = (item.tags || [])
		.filter(Boolean)
		.map(tag => `<category>${escapeXml(tag)}</category>`)
		.join('')

	const enclosure = buildEnclosure(item.cover)

	return `
		<item>
			<title>${title}</title>
			<link>${link}</link>
			<guid isPermaLink="false">${escapeXml(link)}</guid>
			<description>${description}</description>
			<pubDate>${pubDate}</pubDate>
			${categories}
			${enclosure ?? ''}
		</item>`.trim()
}

// 内容协商要读 Accept 头，必须 dynamic；响应带 Vary: Accept，
// 且 max-age=0 强制回源校验，避免 CDN 把 HTML 发给订阅器（或反之）。
export const dynamic = 'force-dynamic'

const CACHE_HEADERS = {
	'Cache-Control': 'public, max-age=0, must-revalidate',
	Vary: 'Accept'
}

/**
 * 浏览器直开时 Accept 含 text/html，给美化页（iOS Safari 不应用 XSLT，
 * 光靠 xml-stylesheet 在那边没效果）；订阅器 Accept 是 xml 类或通配，给原 XML。
 * ?format=html / ?format=xml 可强制指定，方便调试和兜底。
 */
const wantsHtml = (request: Request): boolean => {
	const format = new URL(request.url).searchParams.get('format')
	if (format === 'html') return true
	if (format === 'xml') return false
	const accept = request.headers.get('accept') ?? ''
	return accept.split(',').some(part => {
		const [type, ...params] = part.trim().split(';')
		if (type.trim().toLowerCase() !== 'text/html') return false
		const q = params.map(p => p.trim()).find(p => p.startsWith('q='))
		return !q || Number.parseFloat(q.slice(2)) > 0
	})
}

export function GET(request: Request): Response {
	const title = siteContent.meta?.title || '2025 Blog'
	const description = siteContent.meta?.description || 'Latest updates from 2025 Blog'
	const visible = blogs.filter(item => item?.slug)

	if (wantsHtml(request)) {
		const html = buildRssHtmlPage({
			siteTitle: title,
			description,
			feedUrl: FEED_URL,
			siteUrl: SITE_ORIGIN,
			items: visible.map(item => ({
				title: item.title || item.slug,
				link: `${SITE_ORIGIN}/blog/${item.slug}`,
				date: item.date,
				tags: (item.tags || []).filter(Boolean),
				summary: item.summary,
				cover: item.cover ? (/^https?:\/\//.test(item.cover) ? item.cover : `${SITE_ORIGIN}${item.cover}`) : undefined
			}))
		})
		return new Response(html, {
			headers: { 'Content-Type': 'text/html; charset=utf-8', ...CACHE_HEADERS }
		})
	}

	const items = visible.map(serializeItem).join('')

	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/rss.xsl"?>
<rss version="2.0">
	<channel xmlns:atom="http://www.w3.org/2005/Atom">
		<title>${escapeXml(title)}</title>
		<link>${SITE_ORIGIN}</link>
		<atom:link href="${FEED_URL}" rel="self" type="application/rss+xml" />
		<description>${escapeXml(description)}</description>
		<language>zh-CN</language>
		<docs>https://www.rssboard.org/rss-specification</docs>
		<ttl>60</ttl>
		<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
		${items}
	</channel>
</rss>`

	return new Response(rss, {
		headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', ...CACHE_HEADERS }
	})
}
