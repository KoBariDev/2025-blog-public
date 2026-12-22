'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { LyricPlayer, type LyricPlayerRef } from '@applemusic-like-lyrics/react'
import type { LyricLine } from '@applemusic-like-lyrics/core'
import '@applemusic-like-lyrics/core/style.css'
import { LYRIC_OPTIMIZE_OPTIONS, LYRIC_POS_X_SPRING, LYRIC_POS_Y_SPRING, LYRIC_SCALE_SPRING, snapLyricToTime } from './lrc'
import { getMusicEngine } from '@/stores/music-store'

/* 与全屏同一套 AMLL 动画（弹簧/模糊/缩放/逐字填充），只适配面板尺寸与主题色：
 * 全屏是白字大字号；非全屏底色用主题文字色 --color-primary（逐个核过 6 主题：
 * 晴空/春暖/素墨/墨竹/企鹅冰蓝均为浅底，primary 是近黑深色；荷塘月色深底，
 * primary 是近白 #f5f4e7——都是该主题下可读性最高的文字色）。
 * AMLL 逐字填充是单色 + mask alpha（已唱 1 / 未唱 .2），无法真分色，
 * 已唱高亮靠 music.css 里的 brand 色光晕区分。字号按面板收小。
 * style 必须是模块级常量，原因见 lrc.ts 共享配置注释。 */
const LYRIC_TAB_STYLE = {
	'--amll-lp-color': 'var(--color-primary)',
	'--amll-lp-font-size': 'clamp(19px, min(2.4vw, 4.2vh), 29px)',
	'--amll-lp-hover-bg-color': 'transparent'
} as CSSProperties

/**
 * 非全屏歌词 tab：直接用全屏同款 AMLL LyricPlayer，
 * 逐字高亮、译文小字一行、点击行跳转、手动滚动暂停跟随都由 AMLL 负责。
 */
export default function LyricTab({ lyrics, playing, emptyText, onSeek }: {
	lyrics: LyricLine[]
	playing: boolean
	emptyText: string
	onSeek: (ms: number) => void
}) {
	const lyricPlayerRef = useRef<LyricPlayerRef>(null)
	const lastSentTimeRef = useRef(-1)

	// 切歌后强制把当前时间重新喂给 AMLL，避免停在上一首的位置
	useEffect(() => {
		lastSentTimeRef.current = -1
	}, [lyrics])

	// 逐帧推进 AMLL 歌词动画（与全屏一致：仅毫秒变化时写入）
	useEffect(() => {
		let raf = 0
		const frame = () => {
			raf = requestAnimationFrame(frame)
			const audio = getMusicEngine()?.audio
			const amll = lyricPlayerRef.current?.lyricPlayer
			if (!audio || !amll) return
			const ms = Math.round(Math.max(0, audio.currentTime) * 1000)
			if (ms !== lastSentTimeRef.current) {
				lastSentTimeRef.current = ms
				amll.setCurrentTime(ms)
			}
		}
		raf = requestAnimationFrame(frame)
		return () => cancelAnimationFrame(raf)
	}, [])

	const handleLineClick = useCallback(
		(e: { line: { getLine: () => { startTime: number } } }) => {
			const startTime = e.line.getLine().startTime
			if (!Number.isFinite(startTime)) return
			onSeek(startTime)
			/* 点击歌词直接定位：不等 rAF 逐帧喂时间走弹簧长距离滚动，立即落到目标行 */
			snapLyricToTime(lyricPlayerRef.current?.lyricPlayer, startTime)
			lastSentTimeRef.current = Math.max(0, Math.round(startTime))
		},
		[onSeek]
	)

	if (lyrics.length === 0) {
		return (
			<div className='absolute inset-0 flex items-center justify-center'>
				<p className='text-neu-text-muted text-sm'>{emptyText}</p>
			</div>
		)
	}

	return (
		<div className='lyric-tab-amll mask-image-lyrics absolute inset-0 select-none'>
			<LyricPlayer
				ref={lyricPlayerRef}
				lyricLines={lyrics}
				playing={playing}
				alignAnchor='center'
				alignPosition={0.42}
				wordFadeWidth={0.6}
				enableSpring
				enableBlur
				enableScale
				linePosYSpringParams={LYRIC_POS_Y_SPRING}
				linePosXSpringParams={LYRIC_POS_X_SPRING}
				lineScaleSpringParams={LYRIC_SCALE_SPRING}
				onLyricLineClick={handleLineClick}
				optimizeOptions={LYRIC_OPTIMIZE_OPTIONS}
				className='h-full w-full px-6'
				style={LYRIC_TAB_STYLE}
			/>
		</div>
	)
}
