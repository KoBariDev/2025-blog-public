'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { fetchLyricLines, matchesSongQuery } from '@/components/music/lrc'
import type { LyricLine } from '@applemusic-like-lyrics/core'
import { getPlaylists, apiSearch, browsePlaylist, playBrowseSong, getMusicEngine, initMusicEngine, useMusicStore } from '@/stores/music-store'
import '@/components/music/music.css'

const AppleMusicPlayer = dynamic(() => import('@/components/music/AppleMusicPlayer'), { ssr: false })

function fmt(sec: number) {
	if (!Number.isFinite(sec) || sec < 0) return '0:00'
	return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}



/** 歌词行：当前行逐字渐进填充（主题强调色扫过），非当前行按距离渐隐 */
const LyricLineRow = memo(function LyricLineRow({ line, dist, nowMs, onSeek }: {
	line: LyricLine
	dist: number
	nowMs: number
	onSeek: (ms: number) => void
}) {
	const active = dist === 0
	const opacity = active ? 1 : dist === 1 ? 0.55 : dist === 2 ? 0.38 : 0.25
	return (
		<p
			onClick={() => onSeek(line.startTime)}
			style={{ opacity }}
			className={`lyric-line cursor-pointer text-base font-bold ${active ? 'lyric-active' : 'text-neu-text-muted'}`}>
			<span className='lyric-line-inner inline-block'>
				{active && line.words.length > 1
					? line.words.map((w, wi) => {
							const span = Math.max(1, w.endTime - w.startTime)
							const pct = Math.min(100, Math.max(0, ((nowMs - w.startTime) / span) * 100))
							return (
								<span
									key={wi}
									className='lyric-word'
									style={{
										backgroundImage: `linear-gradient(90deg, var(--neu-accent) ${pct}%, color-mix(in srgb, var(--neu-accent) 32%, transparent) ${pct}%)`
									}}>
									{w.word}
								</span>
							)
						})
					: line.words.map(w => w.word).join('')}
			</span>
			{line.translatedLyric ? <span className='mt-1 block text-xs font-medium opacity-70'>{line.translatedLyric}</span> : null}
		</p>
	)
})

/**
 * 音乐页只是全局引擎（src/stores/music-store.ts）的视图：
 * 引擎在 Layout 层单例运行，离开本页去其他页面播放不中断，回来状态还在。
 * 左上角就是博客本身的导航胶囊，不额外加按钮。
 */
export default function MusicPage() {
	const list = useMusicStore(s => s.list)
	const browseList = useMusicStore(s => s.browseList)
	const browsePlaylistId = useMusicStore(s => s.browsePlaylistId)
	const counts = useMusicStore(s => s.counts)
	const playlistId = useMusicStore(s => s.playlistId)
	const current = useMusicStore(s => s.current)
	const playing = useMusicStore(s => s.playing)
	const shuffle = useMusicStore(s => s.shuffle)
	const repeat = useMusicStore(s => s.repeat)
	const time = useMusicStore(s => s.time)
	const duration = useMusicStore(s => s.duration)
	const volume = useMusicStore(s => s.volume)
	const [tab, setTab] = useState<'lyrics' | 'playlist'>('lyrics')
	const [search, setSearch] = useState('')
	const [lyrics, setLyrics] = useState<LyricLine[]>([])
	const [fullscreen, setFullscreen] = useState(false)
	const lyricBoxRef = useRef<HTMLDivElement | null>(null)
	const listBoxRef = useRef<HTMLDivElement | null>(null)
	const locateCurrent = (smooth = true) => {
		const box = listBoxRef.current
		const el = box?.querySelector<HTMLElement>('[data-current="true"]')
		if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: smooth ? 'smooth' : 'auto' })
	}
	// 切到播放列表时直接定位当前歌曲；之后手动滑动不再自动滚（靠右下角定位按钮）
	useEffect(() => {
		if (tab === 'playlist') requestAnimationFrame(() => locateCurrent(false))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tab])

	useEffect(() => {
		initMusicEngine()
	}, [])

	const now = list[current]

	// 与全屏共用同一套歌词逻辑：优先逐字（yrc/qrc），译文小字单独一行
	useEffect(() => {
		if (!now?.lrc && !now?.url) {
			setLyrics([])
			return
		}
		const controller = new AbortController()
		fetchLyricLines(now, controller.signal)
			.then(lines => {
				if (!controller.signal.aborted) setLyrics(lines ?? [])
			})
			.catch(() => {
				if (!controller.signal.aborted) setLyrics([])
			})
		return () => controller.abort()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [now?.lrc, now?.url, now?.songmid])

	const activeLyric = useMemo(() => {
		let idx = -1
		for (let i = 0; i < lyrics.length; i++) if (lyrics[i].startTime <= time * 1000) idx = i
		return idx
	}, [lyrics, time])

	// 逐字填充需要高频时间：rAF 读 audio.currentTime（timeupdate 只有约 4Hz，会跳变）
	const [nowMs, setNowMs] = useState(0)
	useEffect(() => {
		if (tab !== 'lyrics' || !playing) {
			setNowMs(time * 1000)
			return
		}
		let raf = 0
		const tick = () => {
			const audio = getMusicEngine()?.audio
			if (audio) setNowMs(audio.currentTime * 1000)
			raf = requestAnimationFrame(tick)
		}
		raf = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(raf)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tab, playing])

	// 行切换平滑滚动居中：自写缓动动画，避免原生 smooth 被频繁打断重启；手动滚动后暂停自动跟随 3 秒
	const lyricScrollAnim = useRef(0)
	const lyricManualUntil = useRef(0)
	useEffect(() => {
		const box = lyricBoxRef.current
		const el = box?.children[activeLyric] as HTMLElement | undefined
		if (!box || !el || Date.now() < lyricManualUntil.current) return
		const target = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2
		const start = box.scrollTop
		const delta = target - start
		if (Math.abs(delta) < 2) return
		cancelAnimationFrame(lyricScrollAnim.current)
		const t0 = performance.now()
		const dur = 600
		const step = (t: number) => {
			const k = Math.min(1, (t - t0) / dur)
			box.scrollTop = start + delta * (1 - Math.pow(1 - k, 3))
			if (k < 1) lyricScrollAnim.current = requestAnimationFrame(step)
		}
		lyricScrollAnim.current = requestAnimationFrame(step)
		return () => cancelAnimationFrame(lyricScrollAnim.current)
	}, [activeLyric])

	const filtered = useMemo(
		() => browseList.map((song, i) => ({ song, i })).filter(({ song }) => matchesSongQuery(song, search)),
		[browseList, search]
	)
	// 浏览的正是播放队列时才有「当前歌曲」高亮/定位
	const browsingQueue = browsePlaylistId === playlistId
	const isCurrent = (i: number) => browsingQueue && i === current
	const eng = () => getMusicEngine()
	const progress = duration > 0 ? (time / duration) * 100 : 0

	return (
		<div className='relative mx-auto w-full max-w-6xl px-4 pt-24 pb-16 sm:px-6'>
			<div className='music-player-widget'>
				<div className='music-panel bg-neu-base shadow-neu-out relative overflow-hidden rounded-[40px] p-6 backdrop-blur-xl md:p-8'>
					<div className='flex min-h-[560px] flex-col gap-8 lg:flex-row lg:gap-10'>
						{/* LEFT */}
						<div className='flex flex-col gap-5 lg:w-1/2'>
							<div className='flex flex-col items-center gap-4'>
								<div className='bg-neu-base shadow-neu-in border-6 relative flex aspect-square w-full max-w-[260px] items-center justify-center rounded-full  bg-[#18181b] shadow-2xl'>
									<div
										className='pointer-events-none absolute top-0 right-4 z-20 h-36 w-8 transition-transform duration-1000 ease-in-out'
										style={{ transform: playing ? 'rotate(24deg)' : 'rotate(0deg)', transformOrigin: '16px 16px' }}>
										<div className='bg-neu-base shadow-neu-out absolute top-0 left-1/2 z-20 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-4 border-white/20'>
											<div className='h-4 w-4 rounded-full bg-gray-400 shadow-inner' />
										</div>
										<div className='absolute top-6 left-1/2 z-10 h-24 w-2 -translate-x-1/2 rounded-full bg-gradient-to-b from-gray-300 to-gray-400 shadow-md' />
										<div className='absolute bottom-0 left-1/2 flex h-10 w-6 -translate-x-1/2 flex-col items-center rounded-md bg-gray-800 shadow-lg'>
											<div className='mt-2 h-1 w-full bg-gray-600' />
											<div className='mt-auto mb-[-2px] h-2 w-0.5 bg-white' />
										</div>
									</div>
									<div className='relative flex h-[92%] w-[92%] items-center justify-center overflow-hidden rounded-full bg-[#111] shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]'>
										<div
											className='animate-spin-slow absolute inset-0 rounded-full bg-[conic-gradient(#1a1a1a_0deg,#2a2a2a_45deg,#111_90deg,#1a1a1a_135deg,#2a2a2a_180deg,#111_225deg,#1a1a1a_270deg,#2a2a2a_315deg,#1a1a1a_360deg)] shadow-inner'
											style={{ animationPlayState: playing ? 'running' : 'paused' }}>
											<div className='absolute inset-0 rounded-full border border-white/5 bg-[repeating-radial-gradient(#000_0,#000_1px,transparent_2px,transparent_4px)] opacity-30' />
										</div>
										<div className='animate-spin-slow relative h-[54%] w-[54%] overflow-hidden rounded-full border-[4px] border-[#111] shadow-xl' style={{ animationPlayState: playing ? 'running' : 'paused' }}>
											{now?.cover && (
												// eslint-disable-next-line @next/next/no-img-element
												<img alt='Cover' className='h-full w-full object-cover' src={now.cover} />
											)}
											<div className='absolute top-1/2 left-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-gray-500 bg-[#e5e5e5] shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)]' />
										</div>
										<div className='pointer-events-none absolute inset-0 z-10 rounded-full bg-gradient-to-tr from-white/10 to-transparent opacity-60' />
									</div>
								</div>
								<div className='w-full max-w-[260px] space-y-1.5 text-center'>
									<h2 className='text-neu-text truncate text-lg font-bold tracking-tight'>{now?.title || 'Loading...'}</h2>
									<p className='truncate font-mono text-sm font-bold tracking-widest uppercase' style={{ color: 'var(--color-brand)', textShadow: '0 0 15px color-mix(in srgb, var(--color-brand) 50%, transparent)' }}>
										{now?.artist || 'Loading...'}
									</p>
								</div>
							</div>

							<div className='flex items-center gap-3 px-4'>
								<span className='w-10 text-right font-mono text-xs font-bold text-gray-500'>{fmt(time)}</span>
								<div
									className='relative h-1.5 flex-1 cursor-pointer overflow-hidden rounded-full bg-gray-300 shadow-inner'
									onClick={e => {
										const rect = e.currentTarget.getBoundingClientRect()
										const ratio = (e.clientX - rect.left) / rect.width
										const audio = eng()?.audio
										if (audio && duration > 0) audio.currentTime = ratio * duration
									}}>
									<div className='absolute top-0 left-0 h-full transition-all duration-100 ease-linear' style={{ width: `${progress}%`, backgroundColor: 'var(--color-brand)' }} />
								</div>
								<span className='w-10 font-mono text-xs font-bold text-gray-500'>{fmt(duration)}</span>
							</div>

							<div>
								<div className='music-subpanel bg-neu-base shadow-neu-in border-neu-border flex flex-col overflow-hidden rounded-2xl border'>
									<div className='border-neu-border/50 flex items-center gap-2 border-b bg-black/5 px-3 py-2.5'>
										<div className='h-4 w-1 shrink-0 rounded-full' style={{ backgroundColor: 'var(--color-brand)' }} />
										<span className='text-sm font-extrabold tracking-wide' style={{ color: 'var(--color-brand)' }}>
											歌单列表
										</span>
									</div>
									<div className='hide-scrollbar h-[8.25rem] overflow-y-auto [overscroll-behavior-y:contain]'>
										<ul className='grid grid-cols-2 gap-1.5 p-2'>
											{getPlaylists().map(pl => {
												const active = browsePlaylistId === pl.id
												return (
													<li
														key={pl.id}
														onClick={() => { void browsePlaylist(pl.id); setTab('playlist') }}
														className={`group flex cursor-pointer items-center gap-1.5 music-item rounded-xl p-2 transition-all ${active ? 'border-0' : 'hover:border-neu-border/50 border border-transparent hover:bg-black/5'}`}
														style={active ? { backgroundColor: 'color-mix(in srgb, var(--color-brand) 15%, transparent)' } : undefined}>
														<svg
															xmlns='http://www.w3.org/2000/svg'
															width='14'
															height='14'
															viewBox='0 0 24 24'
															fill='none'
															stroke='currentColor'
															strokeWidth='2.5'
															strokeLinecap='round'
															strokeLinejoin='round'
															className={`shrink-0 ${active ? '' : 'text-neu-text-muted'}`}
															style={active ? { color: 'var(--color-brand)' } : undefined}>
															<path d='M9 18V5l12-2v13' />
															<circle cx='6' cy='18' r='3' />
															<circle cx='18' cy='16' r='3' />
														</svg>
														<div className='min-w-0 flex-1'>
															<h3 className={`truncate text-sm leading-tight font-extrabold ${active ? '' : 'text-neu-text'}`} style={active ? { color: 'var(--color-brand)' } : undefined}>
																{pl.name}
															</h3>
														</div>
														<span className={`shrink-0 text-xs font-bold ${active ? '' : 'text-neu-text-muted'}`} style={active ? { color: 'var(--color-brand)' } : undefined}>
															{counts[pl.id] ?? '…'}首
														</span>
													</li>
												)
											})}
										</ul>
									</div>
									<div className='border-neu-border/30 flex items-center justify-center border-t bg-gradient-to-b from-transparent to-black/5 py-1'>
										<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='3' strokeLinecap='round' strokeLinejoin='round' className='text-neu-text-muted/30'>
											<path d='m6 9 6 6 6-6' />
										</svg>
									</div>
								</div>
							</div>
						</div>

						{/* RIGHT */}
						<div className='flex flex-col lg:w-1/2'>
							<div className='music-panel shadow-neu-in border-neu-border bg-neu-base relative flex min-h-[440px] flex-1 flex-col overflow-hidden rounded-[24px] border transition-colors duration-300'>
								<div className='border-neu-border relative z-10 flex items-center justify-between music-panel-top rounded-t-[24px] border-b p-4 backdrop-blur-md'>
									<div className='music-item flex gap-1 rounded-xl bg-black/5 p-1 backdrop-blur-sm'>
										<button
											onClick={() => setTab('playlist')}
											className={`flex items-center gap-1.5 music-item rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${tab === 'playlist' ? 'bg-neu-btn-bg text-neu-btn-text shadow-sm' : 'text-neu-text-muted hover:text-neu-btn-text'}`}>
											<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
												<path d='M21 15V6' />
												<path d='M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z' />
												<path d='M12 12H3' />
												<path d='M16 6H3' />
												<path d='M12 18H3' />
											</svg>{' '}
											播放列表
										</button>
										<button
											onClick={() => setTab('lyrics')}
											className={`flex items-center gap-1.5 music-item rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${tab === 'lyrics' ? 'bg-neu-btn-bg text-neu-btn-text shadow-sm' : 'text-neu-text-muted hover:text-neu-btn-text'}`}>
											<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
												<path d='m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12' />
												<path d='M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5' />
												<circle cx='16' cy='7' r='5' />
											</svg>{' '}
											歌词
										</button>
										<button
											type='button'
											title='全屏播放'
											onClick={() => setFullscreen(true)}
											className='text-neu-text-muted hover:text-neu-btn-text flex items-center gap-1.5 music-item rounded-lg px-3 py-1.5 text-xs font-bold transition-all'>
											<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
												<path d='m21 21-6-6m6 6v-4.8m0 4.8h-4.8' />
												<path d='M3 16.2V21m0 0h4.8M3 21l6-6' />
												<path d='M21 7.8V3m0 0h-4.8M21 3l-6 6' />
												<path d='M3 7.8V3m0 0h4.8M3 3l6 6' />
											</svg>{' '}
											全屏
										</button>
									</div>
									<div className='flex items-center gap-1.5 rounded-full border border-black/5 bg-black/5 px-2.5 py-1'>
										<span className={`h-2 w-2 rounded-full ${playing ? 'bg-emerald-400' : 'bg-red-400'}`} />
										<span className='font-mono text-[10px] font-bold tracking-wider text-gray-600'>{playing ? '播放中' : '待机'}</span>
									</div>
								</div>

								<div className='relative z-10 min-h-[280px] flex-1 overflow-hidden'>
									{tab === 'lyrics' ? (
										<div
								ref={lyricBoxRef}
								onWheel={() => { lyricManualUntil.current = Date.now() + 3000; cancelAnimationFrame(lyricScrollAnim.current) }}
								onTouchMove={() => { lyricManualUntil.current = Date.now() + 3000; cancelAnimationFrame(lyricScrollAnim.current) }}
								className='mask-image-lyrics hide-scrollbar absolute inset-0 space-y-6 overflow-y-auto px-6 py-[38%] text-center select-none'>
								{lyrics.length === 0 ? (
									<p className='text-neu-text-muted text-sm'>{now ? '纯音乐，请您欣赏' : 'Loading lyrics...'}</p>
								) : (
									lyrics.map((line, i) => (
										<LyricLineRow
											key={i}
											line={line}
											dist={Math.abs(i - activeLyric)}
											nowMs={i === activeLyric ? nowMs : 0}
											onSeek={ms => {
												const audio = eng()?.audio
												if (audio) audio.currentTime = ms / 1000
											}}
										/>
									))
								)}
							</div>
									) : (
										<div className='absolute inset-0 flex flex-col'>
											<div className='shrink-0 px-4 pt-4 pb-2'>
												<div className='music-subpanel border-neu-border flex items-center gap-2 rounded-2xl border bg-black/5 px-3 py-2.5 shadow-inner'>
													<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='text-neu-text-muted shrink-0'>
														<circle cx='11' cy='11' r='8' />
														<path d='m21 21-4.3-4.3' />
													</svg>
													<input
														type='text' inputMode='search'
														value={search}
														onChange={e => setSearch(e.target.value)}
														onKeyDown={e => {
															if (e.key === 'Enter' && search.trim()) void apiSearch(search.trim())
														}}
														placeholder='搜索歌曲、歌手（回车全网搜索）'
														autoComplete='off'
														className='text-neu-text placeholder:text-neu-text-muted w-full bg-transparent text-sm outline-none [color-scheme:inherit] [&::-webkit-search-cancel-button]:hidden'
													/>
												</div>
											</div>
											<div ref={listBoxRef} className='custom-scrollbar relative flex-1 overflow-y-auto px-4 pb-4'>
												{filtered.length === 0 ? (
													<div className='border-neu-border/70 text-neu-text-muted music-subpanel rounded-2xl border border-dashed bg-black/[0.02] px-4 py-8 text-center text-sm'>没有找到匹配的歌曲</div>
												) : (
													<ul className='space-y-3'>
														{filtered.map(({ song, i }) => (
															<li
																key={`${song.url}-${i}`}
																data-current={isCurrent(i) || undefined}
																onClick={() => playBrowseSong(i)}
																className={`group flex cursor-pointer items-center gap-3 music-item rounded-2xl border p-3 transition-all hover:bg-black/5 ${isCurrent(i) ? 'border-neu-border bg-black/5' : 'border-transparent'}`}>
																<span className='text-neu-text-muted w-6 text-center font-mono text-sm font-bold'>{String(i + 1).padStart(2, '0')}</span>
																<div className='border-neu-border/50 relative h-12 w-12 shrink-0 music-item overflow-hidden rounded-lg border'>
																	{song.cover && (
																		// eslint-disable-next-line @next/next/no-img-element
																		<img src={song.cover} className='h-full w-full object-cover transition-transform duration-700 group-hover:scale-110' alt='cover' loading='lazy' />
																	)}
																	{isCurrent(i) && playing && (
																		<div className='absolute inset-0 flex items-center justify-center bg-black/10'>
																			<div className='flex h-4 w-1.5 items-end justify-center gap-0.5'>
																				<div className='h-2 w-0.5 animate-pulse bg-white' />
																				<div className='h-3 w-0.5 animate-pulse bg-white delay-75' />
																				<div className='h-1 w-0.5 animate-pulse bg-white delay-150' />
																			</div>
																		</div>
																	)}
																</div>
																<div className='flex min-w-0 flex-1 flex-col justify-center gap-1'>
																	<h3 className='text-neu-text truncate text-sm leading-none font-bold'>{song.title || 'Unknown Title'}</h3>
																	<p className='text-neu-text-muted truncate text-[11px] tracking-wider uppercase'>{song.artist || 'Unknown Artist'}</p>
																</div>
															</li>
														))}
													</ul>
												)}
											</div>
											<button
												onClick={() => locateCurrent()}
												className='music-item border-neu-border absolute right-4 bottom-4 z-10 grid h-9 w-9 place-items-center rounded-full border shadow-md backdrop-blur transition active:scale-95'
												style={{ backgroundColor: 'var(--color-card)', color: 'var(--color-brand)' }}
												aria-label='定位当前歌曲'
												title='定位当前歌曲'>
												<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'><circle cx='12' cy='12' r='3' /><path d='M12 2v3M12 19v3M2 12h3M19 12h3' /></svg>
											</button>
										</div>
									)}
								</div>
							</div>

							<div className='music-subpanel bg-neu-base shadow-neu-in border-neu-border mt-2 flex flex-col items-center gap-2.5 rounded-2xl border p-4'>
								<div className='flex items-center justify-center gap-3'>
									<button
										onClick={() => eng()?.toggleShuffle()}
										className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${shuffle ? '' : 'text-neu-text-muted hover:text-neu-text'}`}
										style={shuffle ? { color: 'var(--color-brand)' } : undefined}
										aria-label='随机播放'>
										<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
											<path d='M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22' />
											<path d='m18 2 4 4-4 4' />
											<path d='M2 6h1.9c1.5 0 2.9.9 3.6 2.2' />
											<path d='M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8' />
											<path d='m18 14 4 4-4 4' />
										</svg>
									</button>
									<button onClick={() => eng()?.prevSong()} className='bg-neu-base shadow-neu-out flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95' aria-label='上一首'>
										<svg xmlns='http://www.w3.org/2000/svg' width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='text-neu-text fill-current'>
											<polygon points='19 20 9 12 19 4 19 20' />
											<line x1='5' x2='5' y1='19' y2='5' />
										</svg>
									</button>
									<button
										onClick={() => eng()?.togglePlay()}
										className='flex h-14 w-14 cursor-pointer items-center justify-center rounded-full transition-all hover:scale-105 active:scale-95'
										style={{ backgroundColor: 'var(--color-brand)', color: 'var(--color-bg)' }}
										aria-label={playing ? '暂停' : '播放'}>
										{playing ? (
											<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='fill-current'>
												<rect x='6' y='4' width='4' height='16' />
												<rect x='14' y='4' width='4' height='16' />
											</svg>
										) : (
											<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='ml-0.5 fill-current'>
												<polygon points='6 3 20 12 6 21 6 3' />
											</svg>
										)}
									</button>
									<button onClick={() => eng()?.nextSong(false)} className='bg-neu-base shadow-neu-out flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95' aria-label='下一首'>
										<svg xmlns='http://www.w3.org/2000/svg' width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='text-neu-text fill-current'>
											<polygon points='5 4 15 12 5 20 5 4' />
											<line x1='19' x2='19' y1='5' y2='19' />
										</svg>
									</button>
									<button
										onClick={() => eng()?.toggleRepeat()}
										className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-all ${repeat !== 'off' ? '' : 'text-neu-text-muted hover:text-neu-text'}`}
										style={repeat !== 'off' ? { color: 'var(--color-brand)' } : undefined}
										aria-label='循环模式'>
										<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
											<path d='m17 2 4 4-4 4' />
											<path d='M3 11v-1a4 4 0 0 1 4-4h14' />
											<path d='m7 22-4-4 4-4' />
											<path d='M21 13v1a4 4 0 0 1-4 4H3' />
										</svg>
										{repeat === 'one' && <span className='absolute top-0 right-0 text-[8px] font-black'>1</span>}
									</button>
								</div>
								<div className='flex items-center gap-1.5 pt-1'>
									<svg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='shrink-0 text-gray-400'>
										<path d='M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z' />
										<path d='M16 9a5 5 0 0 1 0 6' />
										<path d='M19.364 18.364a9 9 0 0 0 0-12.728' />
									</svg>
									<div
										className='relative h-1.5 w-28 cursor-pointer overflow-hidden rounded-full bg-gray-300'
										onClick={e => {
											const rect = e.currentTarget.getBoundingClientRect()
											const v = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
											const audio = eng()?.audio
											if (audio) audio.volume = v
										}}>
										<div className='absolute top-0 left-0 h-full' style={{ width: `${volume * 100}%`, backgroundColor: 'var(--color-brand)' }} />
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>

			{fullscreen && (
				<AppleMusicPlayer
					list={browseList}
					browsePlaylistId={browsePlaylistId}
					queuePlaylistId={playlistId}
					onPlayBrowseSong={playBrowseSong}
					playlists={getPlaylists()}
					playlistCounts={counts}
					playlistSongs={{}}
					onClose={() => setFullscreen(false)}
					onSelectPlaylist={id => void browsePlaylist(id)}
					onApiSearch={q => void apiSearch(q)}
				/>
			)}
		</div>
	)
}
