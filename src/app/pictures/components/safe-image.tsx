'use client'

import { useEffect, useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SafeImageProps {
	src: string
	alt?: string
	className?: string
	/** 首屏关键图可关掉懒加载，默认 lazy */
	eager?: boolean
	onLoad?: (e: React.SyntheticEvent<HTMLImageElement>) => void
}

/** 淡入兜底：onLoad 万一没触发（缓存竞态/Safari 懒加载不触发），超时也把图显示出来 */
const FADE_FALLBACK_MS = 4000

const retrySrc = (src: string) => {
	if (src.startsWith('data:') || src.startsWith('blob:')) return src
	return `${src}${src.includes('?') ? '&' : '?'}_retry=1`
}

/**
 * 相册统一图片：懒加载 + async 解码 + 加载淡入 + 失败重试一次 + 失败占位。
 * 单张图挂掉只显示占位，不影响整页渲染。
 */
export function SafeImage({ src, alt = 'picture', className, eager = false, onLoad }: SafeImageProps) {
	const [failed, setFailed] = useState(false)
	const [loaded, setLoaded] = useState(false)
	const [attempt, setAttempt] = useState(0)
	const imgRef = useRef<HTMLImageElement>(null)

	useEffect(() => {
		setFailed(false)
		setLoaded(false)
		setAttempt(0)
	}, [src])

	// 缓存图可能在 effect 执行前就 load 完，onLoad 恢复的 opacity 会被上面的重置冲掉；
	// 这里按 img.complete 兜底确认真实加载状态
	useEffect(() => {
		const img = imgRef.current
		if (img?.complete && img.naturalWidth > 0) setLoaded(true)
	}, [src, attempt])

	// 淡入超时兜底：图片其实已到但 onLoad 没来时，不让它一直 opacity-0 白着
	useEffect(() => {
		if (loaded || failed) return
		const timer = window.setTimeout(() => setLoaded(true), FADE_FALLBACK_MS)
		return () => window.clearTimeout(timer)
	}, [src, attempt, loaded, failed])

	if (failed) {
		return (
			<div
				role='img'
				aria-label={`${alt}（加载失败）`}
				className={cn('flex aspect-4/3 flex-col items-center justify-center gap-1.5 bg-black/5 text-neutral-400', className)}>
				<ImageOff className='h-5 w-5' />
				<span className='text-[11px]'>图片加载失败</span>
			</div>
		)
	}

	return (
		<img
			key={attempt}
			ref={imgRef}
			src={attempt === 0 ? src : retrySrc(src)}
			alt={alt}
			loading={eager ? 'eager' : 'lazy'}
			decoding='async'
			draggable={false}
			onLoad={e => {
				setLoaded(true)
				onLoad?.(e)
			}}
			onError={() => {
				// 失败先自动重试一次（换地址绕开坏缓存），再失败才占位
				if (attempt === 0) {
					setLoaded(false)
					setAttempt(1)
				} else {
					setFailed(true)
				}
			}}
			className={cn('transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0', className)}
		/>
	)
}
