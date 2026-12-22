'use client'

import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useRouter, usePathname } from 'next/navigation'
import Card from '@/components/card'
import { useCenterStore } from '@/hooks/use-center'
import { useConfigStore } from '@/stores/config-store'
import { CARD_SPACING } from '@/consts'
import MusicSVG from '@/svgs/music.svg'
import PlaySVG from '@/svgs/play.svg'
import { HomeDraggableLayer } from '../app/(home)/home-draggable-layer'
import { Pause, ArrowUpRight } from 'lucide-react'
import clsx from 'clsx'
import { useSize } from '@/hooks/use-size'
import { getMusicEngine, initMusicEngine, useMusicStore } from '@/stores/music-store'

/**
 * 右下角音乐组件：全局引擎（music-store）的迷你视图。
 * 点击卡片打开 /music 页面；播放/暂停按钮直接控制全局引擎。
 * 原 JaneDoe.flac 的独立播放逻辑已退役，避免与全局播放器双路冲突——
 * 现在全站只有一个 audio，页面切换不中断。
 */
export default function MusicCard() {
	const { maxSM } = useSize()
	const pathname = usePathname()
	const router = useRouter()
	const center = useCenterStore()
	const { cardStyles } = useConfigStore()
	const styles = cardStyles.musicCard
	const hiCardStyles = cardStyles.hiCard
	const clockCardStyles = cardStyles.clockCard
	const calendarCardStyles = cardStyles.calendarCard

	const list = useMusicStore(s => s.list)
	const current = useMusicStore(s => s.current)
	const isPlaying = useMusicStore(s => s.playing)
	const time = useMusicStore(s => s.time)
	const duration = useMusicStore(s => s.duration)
	const [portalNode, setPortalNode] = useState<HTMLElement | null>(null)

	const isHomePage = pathname === '/'
	const isMusicPage = pathname.startsWith('/music')
	const now = list[current]
	const progress = duration > 0 ? (time / duration) * 100 : 0

	useEffect(() => {
		if (maxSM && isHomePage) {
			const node = document.getElementById('mobile-music-portal')
			if (node) setPortalNode(node)

			const interval = setInterval(() => {
				const n = document.getElementById('mobile-music-portal')
				if (n && n !== portalNode) {
					setPortalNode(n)
					clearInterval(interval)
				}
			}, 100)
			return () => clearInterval(interval)
		} else {
			setPortalNode(null)
		}
	}, [maxSM, isHomePage, portalNode])

	const position = useMemo(() => {
		// 非首页：固定右下角，作为打开音乐页的入口 + 迷你播放控制
		if (!isHomePage) {
			return {
				x: center.width - (maxSM ? hiCardStyles.width : styles.width) - 16,
				y: center.height - styles.height - (maxSM ? 80 : 16)
			}
		}

		// 首页默认位置（可拖拽布局）
		return {
			x: styles.offsetX !== null ? center.x + styles.offsetX : center.x + CARD_SPACING + hiCardStyles.width / 2 - styles.offset,
			y: styles.offsetY !== null ? center.y + styles.offsetY : center.y - clockCardStyles.offset + CARD_SPACING + calendarCardStyles.height + CARD_SPACING
		}
	}, [isHomePage, center, styles, hiCardStyles, clockCardStyles, calendarCardStyles])

	const { x, y } = position

	// 音乐页本身已有完整播放器，不再叠加迷你卡
	if (isMusicPage) return null

	const togglePlayPause = (e: React.MouseEvent) => {
		e.stopPropagation()
		initMusicEngine()
		getMusicEngine()?.togglePlay()
	}

	// 移动端非首页：大卡遮挡视线，收成左下角小圆形旋转封面（播放不中断）。
	// 点小圆 = 播放/暂停（中央图标示意）；右上角小箭头 = 进音乐页，两个入口不冲突。
	if (maxSM && !isHomePage) {
		return (
			<div className='fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-50 h-12 w-12'>
				<button
					type='button'
					onClick={togglePlayPause}
					title={isPlaying ? '暂停' : '播放'}
					aria-label={isPlaying ? '暂停' : '播放'}
					className='border-border bg-card relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border shadow-lg backdrop-blur-md'>
					{now?.cover ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img src={now.cover} alt='' className={clsx('h-full w-full rounded-full object-cover', isPlaying && 'animate-[spin_8s_linear_infinite]')} />
					) : (
						<MusicSVG className='h-6 w-6' />
					)}
					<span className='absolute inset-0 flex items-center justify-center rounded-full bg-black/35 text-white'>
						{isPlaying ? <Pause className='h-5 w-5' /> : <PlaySVG className='ml-0.5 h-5 w-5' />}
					</span>
				</button>
				<button
					type='button'
					onClick={() => router.push('/music')}
					title='打开音乐页'
					aria-label='打开音乐页'
					className='border-border bg-card text-primary absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border shadow-md backdrop-blur-md'>
					<ArrowUpRight className='h-3.5 w-3.5' />
				</button>
			</div>
		)
	}

	const content = (
		<HomeDraggableLayer cardKey='musicCard' x={x} y={y} width={styles.width} height={styles.height}>
			<Card
				order={styles.order}
				width={maxSM ? hiCardStyles.width : styles.width}
				height={styles.height}
				x={x}
				y={y}
				className={clsx('flex cursor-pointer items-center gap-3', !isHomePage || (maxSM && !portalNode) ? 'fixed z-50' : 'max-sm:static')}>
				<div className='flex w-full items-center gap-3' onClick={() => router.push('/music')} title='打开音乐页'>
					{now?.cover ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img src={now.cover} alt='' className={clsx('h-10 w-10 shrink-0 rounded-full object-cover', isPlaying && 'animate-[spin_8s_linear_infinite]')} />
					) : (
						<MusicSVG className='h-8 w-8 shrink-0' />
					)}

					<div className='min-w-0 flex-1'>
						<div className='text-secondary truncate text-sm'>{now ? `${now.title} · ${now.artist}` : '音乐'}</div>

						<div className='music-progress-track mt-1 h-2 rounded-full bg-white/60'>
							<div className='bg-linear h-full rounded-full transition-all duration-300' style={{ width: `${progress}%` }} />
						</div>
					</div>

					<button onClick={togglePlayPause} className='music-play-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white transition-all hover:opacity-85' aria-label={isPlaying ? '暂停' : '播放'}>
						{isPlaying ? <Pause className='text-brand h-4 w-4' /> : <PlaySVG className='text-brand ml-1 h-4 w-4' />}
					</button>
				</div>
			</Card>
		</HomeDraggableLayer>
	)

	if (portalNode && maxSM && isHomePage) {
		return createPortal(content, portalNode)
	}

	return content
}
