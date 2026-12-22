'use client'

import { useEffect, useRef } from 'react'
import { useConfigStore } from '@/stores/config-store'
import { getThemePreset } from '@/config/themes'

const GISCUS_ORIGIN = 'https://giscus.app'

function themeUrl(themeId?: string | null) {
	// 版本号破 jsDelivr / 浏览器对主题 CSS 的缓存，改 CSS 时递增
	const file = `${getThemePreset(themeId).id}.css?v=7`
	// Vercel 预览有登录保护，giscus 服务器抓不到 CSS，改走 jsDelivr 读分支文件；正式站用自身 origin
	if (window.location.hostname.endsWith('vercel.app')) {
		// jsDelivr 分支缓存长，固定到 commit 才能拿到新版 CSS，改 CSS 时同步更新
		return `https://cdn.jsdelivr.net/gh/kobaridev/2025-blog-public@9517f3fe9254155af76bce5f45c789835a69153e/public/giscus/${file}`
	}
	return `${window.location.origin}/giscus/${file}`
}

function currentThemeId() {
	return document.documentElement.dataset.theme
}

/** Giscus 评论区：主题 CSS 随博客主题切换，开关与仓库在站点配置「评论配置」 */
export function GiscusComments({ slug }: { slug: string }) {
	const containerRef = useRef<HTMLDivElement>(null)
	const comments = useConfigStore(state => state.siteContent.comments)
	const repo = comments?.repo?.trim() ?? ''
	const repoId = comments?.repoId?.trim() ?? ''
	const category = comments?.category?.trim() ?? ''
	const categoryId = comments?.categoryId?.trim() ?? ''
	// 开关开且四项填完整才渲染，未配置的模板使用者不会连到别人的仓库
	const commentsEnabled = Boolean(comments?.enabled && repo && repoId && category && categoryId)

	// 加载 / 文章切换时重建（mapping=pathname，靠当前路径定位讨论）
	useEffect(() => {
		const container = containerRef.current
		if (!container || !commentsEnabled) return
		container.innerHTML = ''

		// GitHub 登录回跳会带 ?giscus= 令牌参数且页面回到顶部，
		// 须在 client.js 读走参数前捕获，之后把评论区滚回视口
		const returningFromLogin = new URLSearchParams(window.location.search).has('giscus')
		let scrollTimers: number[] = []
		let userScrolled = false
		const markUserScroll = () => {
			userScrolled = true
		}
		const scrollToComments = () => {
			if (userScrolled) return
			container.closest('section')?.scrollIntoView({ block: 'start' })
		}
		let iframeObserver: MutationObserver | null = null
		if (returningFromLogin) {
			window.addEventListener('wheel', markUserScroll, { passive: true })
			window.addEventListener('touchmove', markUserScroll, { passive: true })
			// iframe 插入并加载后滚动，高度变化后再补两次对齐输入框（输入框在顶部）
			iframeObserver = new MutationObserver(() => {
				const iframe = container.querySelector<HTMLIFrameElement>('iframe.giscus-frame')
				if (!iframe) return
				iframeObserver?.disconnect()
				iframe.addEventListener('load', () => {
					scrollToComments()
					iframe.focus({ preventScroll: true })
					scrollTimers = [400, 1200].map(ms => window.setTimeout(scrollToComments, ms))
				})
			})
			iframeObserver.observe(container, { childList: true, subtree: true })
		}

		const script = document.createElement('script')
		script.src = `${GISCUS_ORIGIN}/client.js`
		script.async = true
		script.crossOrigin = 'anonymous'
		const attrs: Record<string, string> = {
			'data-repo': repo,
			'data-repo-id': repoId,
			'data-category': category,
			'data-category-id': categoryId,
			'data-mapping': 'pathname',
			'data-strict': '0',
			'data-reactions-enabled': '1',
			'data-emit-metadata': '0',
			'data-input-position': 'top',
			'data-theme': themeUrl(currentThemeId()),
			'data-lang': 'zh-CN',
			// 登录回跳时急切加载，尽快滚到输入框；平时懒加载
			'data-loading': returningFromLogin ? 'eager' : 'lazy'
		}
		for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value)
		container.appendChild(script)

		return () => {
			iframeObserver?.disconnect()
			scrollTimers.forEach(timer => window.clearTimeout(timer))
			window.removeEventListener('wheel', markUserScroll)
			window.removeEventListener('touchmove', markUserScroll)
			container.innerHTML = ''
		}
	}, [slug, commentsEnabled, repo, repoId, category, categoryId])

	// 主题切换（html[data-theme] 变化）时同步 giscus 主题
	useEffect(() => {
		if (!commentsEnabled) return
		const sync = () => {
			const iframe = containerRef.current?.querySelector<HTMLIFrameElement>('iframe.giscus-frame')
			iframe?.contentWindow?.postMessage({ giscus: { setConfig: { theme: themeUrl(currentThemeId()) } } }, GISCUS_ORIGIN)
		}
		const observer = new MutationObserver(sync)
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
		return () => observer.disconnect()
	}, [commentsEnabled])

	if (!commentsEnabled) return null

	return (
		<section className='mt-12 scroll-mt-24 border-t border-black/5 pt-6'>
			<div className='mb-4 text-sm font-medium'>评论</div>
			<div ref={containerRef} className='giscus' />
		</section>
	)
}
