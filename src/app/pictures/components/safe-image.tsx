'use client'

import { useEffect, useState } from 'react'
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

/**
 * 相册统一图片：懒加载 + async 解码 + 加载淡入 + 失败占位。
 * 单张图挂掉只显示占位，不影响整页渲染。
 */
export function SafeImage({ src, alt = 'picture', className, eager = false, onLoad }: SafeImageProps) {
	const [failed, setFailed] = useState(false)
	const [loaded, setLoaded] = useState(false)

	useEffect(() => {
		setFailed(false)
		setLoaded(false)
	}, [src])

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
			src={src}
			alt={alt}
			loading={eager ? 'eager' : 'lazy'}
			decoding='async'
			draggable={false}
			onLoad={e => {
				setLoaded(true)
				onLoad?.(e)
			}}
			onError={() => setFailed(true)}
			className={cn('transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0', className)}
		/>
	)
}
