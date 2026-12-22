'use client'

import { useEffect, useRef } from 'react'
import { useConfigStore } from '@/stores/config-store'
import { getThemePreset } from '@/config/themes'

const GISCUS_ORIGIN = 'https://giscus.app'

function themeUrl(themeId?: string | null) {
	// 用当前站点 origin：预览/正式站都加载各自部署的主题 CSS
	return `${window.location.origin}/giscus/${getThemePreset(themeId).id}.css`
}

function currentThemeId() {
	return document.documentElement.dataset.theme
}

/** Giscus 评论区：主题 CSS 随博客主题切换，开关在站点配置「功能偏好」 */
export function GiscusComments({ slug }: { slug: string }) {
	const containerRef = useRef<HTMLDivElement>(null)
	const commentsEnabled = useConfigStore(state => state.siteContent.commentsEnabled ?? true)

	// 加载 / 文章切换时重建（mapping=pathname，靠当前路径定位讨论）
	useEffect(() => {
		const container = containerRef.current
		if (!container || !commentsEnabled) return
		container.innerHTML = ''

		const script = document.createElement('script')
		script.src = `${GISCUS_ORIGIN}/client.js`
		script.async = true
		script.crossOrigin = 'anonymous'
		const attrs: Record<string, string> = {
			'data-repo': 'kobaridev/2025-blog-public',
			'data-repo-id': 'R_kgDOQifGsA',
			'data-category': 'General',
			'data-category-id': 'DIC_kwDOQifGsM4DOE9V',
			'data-mapping': 'pathname',
			'data-strict': '0',
			'data-reactions-enabled': '1',
			'data-emit-metadata': '0',
			'data-input-position': 'bottom',
			'data-theme': themeUrl(currentThemeId()),
			'data-lang': 'zh-CN',
			'data-loading': 'lazy'
		}
		for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value)
		container.appendChild(script)

		return () => {
			container.innerHTML = ''
		}
	}, [slug, commentsEnabled])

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
		<section className='mt-12 border-t border-black/5 pt-6'>
			<div className='mb-4 text-sm font-medium'>评论</div>
			<div ref={containerRef} className='giscus' />
		</section>
	)
}
