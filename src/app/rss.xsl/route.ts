import { rssActiveThemeId, rssPageCss, rssPageScript, rssThemeButtons } from '@/lib/rss-page'

/**
 * RSS 浏览器美化样式表（XSLT 1.0），与 /rss.xml 内容协商的 HTML 页共用设计。
 * 订阅器忽略 xml-stylesheet 指令、照常解析 XML；支持 XSLT 的浏览器打开
 * /rss.xml 时渲染成订阅页。iOS Safari 不应用 XSLT，那边靠 HTML 直出。
 */

export const dynamic = 'force-static'
export const revalidate = false

export function GET(): Response {
	const xsl = `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
<xsl:output method="html" encoding="UTF-8" indent="yes"/>
<xsl:template match="/">
<html lang="zh-CN" data-theme="${rssActiveThemeId()}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title><xsl:value-of select="rss/channel/title"/> · RSS 订阅</title>
<style>${rssPageCss}</style>
</head>
<body>
<div class="wrap">
	<header class="hero">
		<span class="badge">RSS FEED</span>
		<h1><xsl:value-of select="rss/channel/title"/></h1>
		<p class="desc"><xsl:value-of select="rss/channel/description"/></p>
		<div class="feed-url">
			<code><xsl:value-of select="rss/channel/atom:link/@href"/></code>
			<button type="button" class="btn" id="copy-feed">复制订阅地址</button>
		</div>
		<p class="hint">这是 RSS 订阅源，把上面的地址粘贴到你的阅读器（Feedly、Inoreader、Reeder、NetNewsWire 等）即可订阅更新。下面是最新文章预览。</p>
		<nav class="themes">${rssThemeButtons}</nav>
	</header>
	<main class="list">
		<xsl:for-each select="rss/channel/item">
		<article class="card">
			<xsl:if test="enclosure[@type='image/jpeg' or @type='image/png' or @type='image/webp' or @type='image/gif']">
				<img class="cover" loading="lazy" alt="">
					<xsl:attribute name="src"><xsl:value-of select="enclosure/@url"/></xsl:attribute>
				</img>
			</xsl:if>
			<div class="card-body">
				<h2><a><xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute><xsl:value-of select="title"/></a></h2>
				<div class="meta">
					<time><xsl:attribute name="data-date"><xsl:value-of select="pubDate"/></xsl:attribute><xsl:value-of select="pubDate"/></time>
					<xsl:for-each select="category"><span class="chip"><xsl:value-of select="."/></span></xsl:for-each>
				</div>
				<p class="summary"><xsl:value-of select="description"/></p>
			</div>
		</article>
		</xsl:for-each>
	</main>
	<footer class="footer">
		<a><xsl:attribute name="href"><xsl:value-of select="rss/channel/link"/></xsl:attribute>← 回到博客首页</a>
	</footer>
</div>
<script>${rssPageScript}</script>
</body>
</html>
</xsl:template>
</xsl:stylesheet>`

	return new Response(xsl, {
		headers: {
			'Content-Type': 'text/xsl; charset=utf-8',
			'Cache-Control': 'public, max-age=0, must-revalidate'
		}
	})
}
