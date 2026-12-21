'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import type { AppleMusicPlaylist, AppleMusicSong } from '@/components/music/lrc'
import { matchesSongQuery } from '@/components/music/lrc'
import '@/components/music/music.css'

const AppleMusicPlayer = dynamic(() => import('@/components/music/AppleMusicPlayer'), { ssr: false })

const API = 'https://music.kobari.de5.net/api'
const DEFAULT_PLAYLIST_ID = '3197517896'

const PLAYLISTS: AppleMusicPlaylist[] = [
	{ id: '10116198879', name: '我的喜欢' },
	{ id: '3197517896', name: '网易云精选' },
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

type ApiSong = { title: string; author: string; pic: string; url: string; lrc: string }

interface MusicEngine {
	playlist: AppleMusicSong[]
	currentIndex: number
	isPlaying: boolean
	isShuffle: boolean
	repeatMode: 'all' | 'one' | 'off'
	activePlaylistId?: string
	audio: HTMLAudioElement
	loadSong: (index: number, autoPlay?: boolean) => void
	togglePlay: () => void
	prevSong: () => void
	nextSong: (auto?: boolean) => void
	toggleShuffle: () => void
	toggleRepeat: () => void
	reorderPlaylist: (fromIndex: number, toIndex: number) => void
}

async function fetchSongs(type: 'playlist' | 'search', id: string): Promise<AppleMusicSong[]> {
	const res = await fetch(`${API}?server=netease&type=${type}&id=${encodeURIComponent(id)}`)
	if (!res.ok) throw new Error(String(res.status))
	const data = (await res.json()) as ApiSong[]
	if (!Array.isArray(data)) return []
	return data.map(s => ({
		title: s.title,
		artist: s.author,
		cover: s.pic?.replace(/^http:\/\//, 'https://') ?? '',
		url: s.url,
		lrc: s.lrc
	}))
}

function emit(name: string) {
	window.dispatchEvent(new Event(name))
}

function fmt(sec: number) {
	if (!Number.isFinite(sec) || sec < 0) return '0:00'
	return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}

type LyricLine = { time: number; text: string }
function parseLrc(raw: string): LyricLine[] {
	const lines: LyricLine[] = []
	for (const line of raw.split('\n')) {
		const m = line.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/)
		if (m && m[3].trim()) lines.push({ time: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() })
	}
	return lines.sort((a, b) => a.time - b.time)
}

export default function MusicPage() {
	const [list, setList] = useState<AppleMusicSong[]>([])
	const [counts, setCounts] = useState<Record<string, number>>({})
	const [playlistId, setPlaylistId] = useState(DEFAULT_PLAYLIST_ID)
	const [current, setCurrent] = useState(0)
	const [playing, setPlaying] = useState(false)
	const [shuffle, setShuffle] = useState(false)
	const [repeat, setRepeat] = useState<'all' | 'one' | 'off'>('all')
	const [time, setTime] = useState(0)
	const [duration, setDuration] = useState(0)
	const [volume, setVolume] = useState(1)
	const [tab, setTab] = useState<'lyrics' | 'playlist'>('lyrics')
	const [search, setSearch] = useState('')
	const [lyrics, setLyrics] = useState<LyricLine[]>([])
	const [fullscreen, setFullscreen] = useState(false)
	const engineRef = useRef<MusicEngine | null>(null)
	const cacheRef = useRef<Record<string, AppleMusicSong[]>>({})
	const lyricBoxRef = useRef<HTMLDivElement | null>(null)

	const setPlaylist = useCallback((songs: AppleMusicSong[], id: string, autoPlayFirst = false) => {
		const eng = engineRef.current
		if (!eng) return
		eng.playlist = songs
		eng.activePlaylistId = id
		eng.currentIndex = 0
		setList(songs)
		setPlaylistId(id)
		setCurrent(0)
		if (songs.length > 0) eng.loadSong(0, autoPlayFirst)
		emit('ryuchan:music:playlistchange')
		emit('ryuchan:music:songchange')
	}, [])

	const loadPlaylist = useCallback(
		async (id: string, autoPlayFirst = false) => {
			const cached = cacheRef.current[id]
			if (cached) {
				setPlaylist(cached, id, autoPlayFirst)
				return
			}
			try {
				const songs = await fetchSongs('playlist', id)
				cacheRef.current[id] = songs
				setCounts(prev => ({ ...prev, [id]: songs.length }))
				setPlaylist(songs, id, autoPlayFirst)
			} catch {
				/* API 不可用时保持当前列表 */
			}
		},
		[setPlaylist]
	)

	const apiSearch = useCallback(
		async (query: string) => {
			try {
				const songs = await fetchSongs('search', query)
				if (songs.length > 0) setPlaylist(songs, 'search', true)
			} catch {
				/* ignore */
			}
		},
		[setPlaylist]
	)

	useEffect(() => {
		const audio = new Audio()
		audio.preload = 'metadata'
		const eng: MusicEngine = {
			playlist: [],
			currentIndex: 0,
			isPlaying: false,
			isShuffle: false,
			repeatMode: 'all',
			activePlaylistId: DEFAULT_PLAYLIST_ID,
			audio,
			loadSong(index, autoPlay = true) {
				const song = eng.playlist[index]
				if (!song) return
				eng.currentIndex = index
				if (audio.src !== song.url) audio.src = song.url
				if (autoPlay) audio.play().catch(() => {})
				emit('ryuchan:music:songchange')
			},
			togglePlay() {
				if (!eng.playlist.length) return
				if (audio.paused) {
					if (!audio.src) eng.loadSong(eng.currentIndex, true)
					else audio.play().catch(() => {})
				} else audio.pause()
			},
			prevSong() {
				if (!eng.playlist.length) return
				if (audio.currentTime > 3) {
					audio.currentTime = 0
					return
				}
				eng.loadSong((eng.currentIndex - 1 + eng.playlist.length) % eng.playlist.length, true)
			},
			nextSong(auto = false) {
				if (!eng.playlist.length) return
				if (auto && eng.repeatMode === 'one') {
					audio.currentTime = 0
					audio.play().catch(() => {})
					return
				}
				if (eng.isShuffle) {
					let next = Math.floor(Math.random() * eng.playlist.length)
					if (eng.playlist.length > 1 && next === eng.currentIndex) next = (next + 1) % eng.playlist.length
					eng.loadSong(next, true)
					return
				}
				const next = eng.currentIndex + 1
				if (next >= eng.playlist.length) {
					if (auto && eng.repeatMode === 'off') {
						eng.isPlaying = false
						emit('ryuchan:music:playchange')
						return
					}
					eng.loadSong(0, true)
				} else eng.loadSong(next, true)
			},
			toggleShuffle() {
				eng.isShuffle = !eng.isShuffle
				emit('ryuchan:music:controlchange')
			},
			toggleRepeat() {
				eng.repeatMode = eng.repeatMode === 'all' ? 'one' : eng.repeatMode === 'one' ? 'off' : 'all'
				emit('ryuchan:music:controlchange')
			},
			reorderPlaylist(fromIndex, toIndex) {
				const [moved] = eng.playlist.splice(fromIndex, 1)
				if (!moved) return
				eng.playlist.splice(toIndex, 0, moved)
				if (eng.currentIndex === fromIndex) eng.currentIndex = toIndex
				else if (fromIndex < eng.currentIndex && toIndex >= eng.currentIndex) eng.currentIndex -= 1
				else if (fromIndex > eng.currentIndex && toIndex <= eng.currentIndex) eng.currentIndex += 1
				setList([...eng.playlist])
				emit('ryuchan:music:controlchange')
			}
		}
		const sync = () => {
			setCurrent(eng.currentIndex)
			setPlaying(!audio.paused)
			setShuffle(eng.isShuffle)
			setRepeat(eng.repeatMode)
			if (eng.activePlaylistId) setPlaylistId(eng.activePlaylistId)
		}
		const onTime = () => {
			setTime(audio.currentTime)
			if (Number.isFinite(audio.duration)) setDuration(audio.duration)
		}
		const onEnded = () => eng.nextSong(true)
		audio.addEventListener('play', sync)
		audio.addEventListener('pause', sync)
		audio.addEventListener('ended', onEnded)
		audio.addEventListener('timeupdate', onTime)
		audio.addEventListener('loadedmetadata', onTime)
		window.addEventListener('ryuchan:music:songchange', sync)
		window.addEventListener('ryuchan:music:controlchange', sync)
		engineRef.current = eng
		;(window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer = eng
		void loadPlaylist(DEFAULT_PLAYLIST_ID)
		// 后台逐个拉歌单首数（同时缓存歌曲，切换秒开）
		;(async () => {
			for (const pl of PLAYLISTS) {
				if (cacheRef.current[pl.id]) continue
				try {
					const songs = await fetchSongs('playlist', pl.id)
					cacheRef.current[pl.id] = songs
					setCounts(prev => ({ ...prev, [pl.id]: songs.length }))
				} catch {
					/* ignore */
				}
			}
		})()
		return () => {
			audio.pause()
			audio.removeAttribute('src')
			delete (window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer
			engineRef.current = null
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	const now = list[current]

	useEffect(() => {
		if (!now?.lrc) {
			setLyrics([])
			return
		}
		let cancelled = false
		fetch(now.lrc)
			.then(r => (r.ok ? r.text() : ''))
			.then(text => {
				if (!cancelled) setLyrics(parseLrc(text))
			})
			.catch(() => {
				if (!cancelled) setLyrics([])
			})
		return () => {
			cancelled = true
		}
	}, [now?.lrc])

	const activeLyric = useMemo(() => {
		let idx = -1
		for (let i = 0; i < lyrics.length; i++) if (lyrics[i].time <= time) idx = i
		return idx
	}, [lyrics, time])

	useEffect(() => {
		const box = lyricBoxRef.current
		const el = box?.children[activeLyric] as HTMLElement | undefined
		if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + 20, behavior: 'smooth' })
	}, [activeLyric])

	const filtered = useMemo(
		() => list.map((song, i) => ({ song, i })).filter(({ song }) => matchesSongQuery(song, search)),
		[list, search]
	)
	const eng = () => engineRef.current
	const progress = duration > 0 ? (time / duration) * 100 : 0

	return (
		<div className='relative mx-auto w-full max-w-6xl px-4 pt-20 pb-16 sm:px-6'>
			<Link
				href='/'
				className='absolute top-5 left-4 z-20 flex items-center gap-1.5 rounded-full bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 shadow-lg shadow-sky-200/40 backdrop-blur-xl transition hover:bg-white active:scale-95 sm:left-6'>
				<svg xmlns='http://www.w3.org/2000/svg' width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round'>
					<path d='m15 18-6-6 6-6' />
				</svg>
				回到首页
			</Link>

			<div className='music-player-widget'>
				<div className='bg-neu-base shadow-neu-out relative overflow-hidden rounded-[40px] p-6 backdrop-blur-xl md:p-8'>
					<div className='flex min-h-[560px] flex-col gap-8 lg:flex-row lg:gap-10'>
						{/* LEFT */}
						<div className='flex flex-col gap-5 lg:w-1/2'>
							<div className='flex flex-col items-center gap-4'>
								<div className='bg-neu-base shadow-neu-in border-6 relative flex aspect-square w-full max-w-[260px] items-center justify-center rounded-full border-white/60 bg-[#18181b] shadow-2xl'>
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
									<p className='truncate font-mono text-sm font-bold tracking-widest uppercase' style={{ color: 'oklch(var(--p))', textShadow: '0 0 15px oklch(var(--p) / 0.5)' }}>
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
									<div className='absolute top-0 left-0 h-full transition-all duration-100 ease-linear' style={{ width: `${progress}%`, backgroundColor: 'oklch(var(--p))' }} />
								</div>
								<span className='w-10 font-mono text-xs font-bold text-gray-500'>{fmt(duration)}</span>
							</div>

							<div>
								<div className='bg-neu-base shadow-neu-in border-neu-border flex flex-col overflow-hidden rounded-2xl border'>
									<div className='border-neu-border/50 flex items-center gap-2 border-b bg-black/5 px-3 py-2.5'>
										<div className='h-4 w-1 shrink-0 rounded-full' style={{ backgroundColor: 'oklch(var(--p))' }} />
										<span className='text-sm font-extrabold tracking-wide' style={{ color: 'oklch(var(--p))' }}>
											歌单列表
										</span>
									</div>
									<div className='hide-scrollbar h-[8.25rem] overflow-y-auto [overscroll-behavior-y:contain]'>
										<ul className='grid grid-cols-2 gap-1.5 p-2'>
											{PLAYLISTS.map(pl => {
												const active = playlistId === pl.id
												return (
													<li
														key={pl.id}
														onClick={() => void loadPlaylist(pl.id, true)}
														className={`group flex cursor-pointer items-center gap-1.5 rounded-xl p-2 transition-all ${active ? 'border-0' : 'hover:border-neu-border/50 border border-transparent hover:bg-black/5'}`}
														style={active ? { backgroundColor: 'oklch(var(--p) / 0.15)' } : undefined}>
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
															style={active ? { color: 'oklch(var(--p))' } : undefined}>
															<path d='M9 18V5l12-2v13' />
															<circle cx='6' cy='18' r='3' />
															<circle cx='18' cy='16' r='3' />
														</svg>
														<div className='min-w-0 flex-1'>
															<h3 className={`truncate text-sm leading-tight font-extrabold ${active ? '' : 'text-neu-text'}`} style={active ? { color: 'oklch(var(--p))' } : undefined}>
																{pl.name}
															</h3>
														</div>
														<span className={`shrink-0 text-xs font-bold ${active ? '' : 'text-neu-text-muted'}`} style={active ? { color: 'oklch(var(--p))' } : undefined}>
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
							<div className='shadow-neu-in border-neu-border bg-neu-base relative flex min-h-[440px] flex-1 flex-col overflow-hidden rounded-[24px] border transition-colors duration-300'>
								<div className='absolute inset-0 z-0 overflow-hidden opacity-20'>
									{now?.cover && (
										// eslint-disable-next-line @next/next/no-img-element
										<img className='h-full w-full scale-150 object-cover blur-[50px] transition-all duration-700' alt='' src={now.cover} />
									)}
								</div>
								<div className='pointer-events-none absolute inset-0 z-[1] bg-white/40 mix-blend-overlay' />
								<div className='border-neu-border relative z-10 flex items-center justify-between rounded-t-[24px] border-b p-4 backdrop-blur-md'>
									<div className='flex gap-1 rounded-xl bg-black/5 p-1 backdrop-blur-sm'>
										<button
											onClick={() => setTab('playlist')}
											className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${tab === 'playlist' ? 'bg-neu-btn-bg text-neu-btn-text shadow-sm' : 'text-neu-text-muted hover:text-neu-btn-text'}`}>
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
											className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${tab === 'lyrics' ? 'bg-neu-btn-bg text-neu-btn-text shadow-sm' : 'text-neu-text-muted hover:text-neu-btn-text'}`}>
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
											className='text-neu-text-muted hover:text-neu-btn-text flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all'>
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
										<div ref={lyricBoxRef} className='mask-image-lyrics hide-scrollbar absolute inset-0 space-y-6 overflow-y-auto p-6 text-center select-none'>
											{lyrics.length === 0 ? (
												<p className='text-neu-text-muted mt-20 text-sm'>{now ? '纯音乐，请您欣赏' : 'Loading lyrics...'}</p>
											) : (
												lyrics.map((line, i) => (
													<p
														key={i}
														onClick={() => {
															const audio = eng()?.audio
															if (audio) audio.currentTime = line.time
														}}
														className={`lyric-line cursor-pointer text-base font-bold transition-opacity ${i === activeLyric ? 'lyric-active' : 'text-neu-text-muted opacity-60'}`}>
														<span className='lyric-line-inner inline-block'>{line.text}</span>
													</p>
												))
											)}
										</div>
									) : (
										<div className='absolute inset-0 flex flex-col'>
											<div className='shrink-0 px-4 pt-4 pb-2'>
												<div className='border-neu-border flex items-center gap-2 rounded-2xl border bg-black/5 px-3 py-2.5 shadow-inner'>
													<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' className='text-neu-text-muted shrink-0'>
														<circle cx='11' cy='11' r='8' />
														<path d='m21 21-4.3-4.3' />
													</svg>
													<input
														type='search'
														value={search}
														onChange={e => setSearch(e.target.value)}
														onKeyDown={e => {
															if (e.key === 'Enter' && search.trim()) void apiSearch(search.trim())
														}}
														placeholder='搜索歌曲、歌手（回车全网搜索）'
														autoComplete='off'
														className='text-neu-text placeholder:text-neu-text-muted w-full bg-transparent text-sm outline-none'
													/>
												</div>
											</div>
											<div className='custom-scrollbar flex-1 overflow-y-auto px-4 pb-4'>
												{filtered.length === 0 ? (
													<div className='border-neu-border/70 text-neu-text-muted rounded-2xl border border-dashed bg-black/[0.02] px-4 py-8 text-center text-sm'>没有找到匹配的歌曲</div>
												) : (
													<ul className='space-y-3'>
														{filtered.map(({ song, i }) => (
															<li
																key={`${song.url}-${i}`}
																onClick={() => eng()?.loadSong(i, true)}
																className={`group flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-all hover:bg-black/5 ${i === current ? 'border-neu-border bg-black/5' : 'border-transparent'}`}>
																<span className='text-neu-text-muted w-6 text-center font-mono text-sm font-bold'>{String(i + 1).padStart(2, '0')}</span>
																<div className='border-neu-border/50 relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border'>
																	{song.cover && (
																		// eslint-disable-next-line @next/next/no-img-element
																		<img src={song.cover} className='h-full w-full object-cover transition-transform duration-700 group-hover:scale-110' alt='cover' loading='lazy' />
																	)}
																	{i === current && playing && (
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
																<div className='text-neu-text-muted font-mono text-xs font-bold'>{song.duration || '--:--'}</div>
															</li>
														))}
													</ul>
												)}
											</div>
										</div>
									)}
								</div>
							</div>

							<div className='bg-neu-base shadow-neu-in border-neu-border mt-2 flex flex-col items-center gap-2.5 rounded-2xl border p-4'>
								<div className='flex items-center justify-center gap-3'>
									<button
										onClick={() => eng()?.toggleShuffle()}
										className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${shuffle ? '' : 'text-neu-text-muted hover:text-neu-text'}`}
										style={shuffle ? { color: 'oklch(var(--p))' } : undefined}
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
										style={{ backgroundColor: 'oklch(var(--p))', color: 'white' }}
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
										style={repeat !== 'off' ? { color: 'oklch(var(--p))' } : undefined}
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
											setVolume(v)
										}}>
										<div className='absolute top-0 left-0 h-full' style={{ width: `${volume * 100}%`, backgroundColor: 'oklch(var(--p))' }} />
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>

			{fullscreen && (
				<AppleMusicPlayer
					list={list}
					playlists={PLAYLISTS}
					playlistCounts={counts}
					playlistSongs={{}}
					onClose={() => setFullscreen(false)}
					onSelectPlaylist={id => void loadPlaylist(id, true)}
					onApiSearch={q => void apiSearch(q)}
				/>
			)}
		</div>
	)
}
