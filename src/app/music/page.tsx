'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Search, SkipBack, SkipForward, ListMusic, Loader2, Shuffle, Repeat, X, ChevronDown } from 'lucide-react'
import clsx from 'clsx'

const API = 'https://music.kobari.de5.net/api'

const PLAYLISTS = [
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

type Song = { title: string; author: string; pic: string; url: string; lrc: string }
type LyricLine = { time: number; text: string }

function parseLrc(raw: string): LyricLine[] {
	const lines: LyricLine[] = []
	for (const line of raw.split('\n')) {
		const m = line.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/)
		if (m) lines.push({ time: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() })
	}
	return lines.filter(l => l.text).sort((a, b) => a.time - b.time)
}

export default function MusicPage() {
	const [playlistId, setPlaylistId] = useState(PLAYLISTS[1].id)
	const [songs, setSongs] = useState<Song[]>([])
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState('')
	const [query, setQuery] = useState('')
	const [searching, setSearching] = useState(false)
	const [current, setCurrent] = useState(-1)
	const [playing, setPlaying] = useState(false)
	const [progress, setProgress] = useState(0)
	const [duration, setDuration] = useState(0)
	const [lyrics, setLyrics] = useState<LyricLine[]>([])
	const [showList, setShowList] = useState(false)
	const [shuffle, setShuffle] = useState(false)
	const [repeatOne, setRepeatOne] = useState(false)
	const audioRef = useRef<HTMLAudioElement | null>(null)
	const lyricBoxRef = useRef<HTMLDivElement | null>(null)
	const listBoxRef = useRef<HTMLDivElement | null>(null)

	const load = useCallback(async (type: string, id: string) => {
		setLoading(true)
		setError('')
		try {
			const res = await fetch(`${API}?server=netease&type=${type}&id=${encodeURIComponent(id)}`)
			if (!res.ok) throw new Error(String(res.status))
			const data = (await res.json()) as Song[]
			setSongs(Array.isArray(data) ? data : [])
			return Array.isArray(data) ? data : []
		} catch {
			setError('加载失败，音乐 API 暂时不可用')
			setSongs([])
			return []
		} finally {
			setLoading(false)
		}
	}, [])

	useEffect(() => {
		setSearching(false)
		setCurrent(-1)
		load('playlist', playlistId)
	}, [playlistId, load])

	const play = useCallback(
		async (index: number, list: Song[] = songs) => {
			const song = list[index]
			if (!song) return
			setCurrent(index)
			const audio = audioRef.current
			if (audio) {
				audio.src = song.url
				audio.play().catch(() => {})
			}
			setLyrics([])
			try {
				const res = await fetch(song.lrc)
				if (res.ok) setLyrics(parseLrc(await res.text()))
			} catch {}
		},
		[songs]
	)

	const next = useCallback(() => {
		if (!songs.length) return
		if (shuffle) play(Math.floor(Math.random() * songs.length))
		else if (current + 1 < songs.length) play(current + 1)
	}, [songs, current, shuffle, play])

	const activeLyric = useMemo(() => {
		let idx = -1
		for (let i = 0; i < lyrics.length; i++) if (lyrics[i].time <= progress) idx = i
		return idx
	}, [lyrics, progress])

	useEffect(() => {
		const box = lyricBoxRef.current
		const el = box?.children[activeLyric] as HTMLElement | undefined
		if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + 24, behavior: 'smooth' })
	}, [activeLyric])

	useEffect(() => {
		if (!showList) return
		const box = listBoxRef.current
		const el = box?.children[current] as HTMLElement | undefined
		if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + 28 })
	}, [showList, current])

	const onSearch = async () => {
		const q = query.trim()
		if (!q) return
		setSearching(true)
		setCurrent(-1)
		await load('search', q)
	}

	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
	const now = current >= 0 ? songs[current] : null
	const cover = now?.pic || songs[0]?.pic || ''

	return (
		<div className='fixed inset-0 z-30 flex flex-col overflow-hidden bg-black text-white'>
			{cover && (
				// eslint-disable-next-line @next/next/no-img-element
				<img src={cover} alt='' className='pointer-events-none absolute inset-0 h-full w-full scale-150 object-cover opacity-70 blur-[90px] saturate-150 transition-all duration-1000' />
			)}
			<div className='pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/60' />

			<header className='relative z-10 flex flex-wrap items-center gap-3 px-5 pt-5 sm:px-8'>
				<button onClick={() => history.back()} className='grid h-9 w-9 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white' aria-label='返回'>
					<ChevronDown className='h-5 w-5' />
				</button>
				<div className='flex max-w-full gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
					{PLAYLISTS.map(p => (
						<button
							key={p.id}
							onClick={() => setPlaylistId(p.id)}
							className={clsx(
								'shrink-0 rounded-full px-4 py-1.5 text-sm transition active:scale-95',
								!searching && playlistId === p.id ? 'bg-white font-semibold text-black' : 'bg-white/15 text-white/85 hover:bg-white/25'
							)}>
							{p.name}
						</button>
					))}
				</div>
				<div className='relative ml-auto'>
					<Search className='absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/50' />
					<input
						value={query}
						onChange={e => setQuery(e.target.value)}
						onKeyDown={e => e.key === 'Enter' && onSearch()}
						placeholder='搜索歌曲'
						className='w-44 rounded-full bg-white/15 py-2 pr-4 pl-10 text-sm text-white outline-none placeholder:text-white/50 focus:bg-white/25 sm:w-56'
					/>
				</div>
			</header>

			<main className='relative z-10 grid min-h-0 flex-1 items-center gap-8 px-6 py-6 sm:px-10 lg:grid-cols-[minmax(300px,460px)_1fr] lg:gap-16 lg:px-20'>
				<section className='mx-auto w-full max-w-[420px]'>
					{cover ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img
							src={cover}
							alt=''
							className={clsx('aspect-square w-full rounded-2xl object-cover shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/10 transition-transform duration-700', !playing && 'scale-[0.97]')}
						/>
					) : (
						<div className='grid aspect-square w-full place-items-center rounded-2xl bg-white/10'>
							<ListMusic className='h-16 w-16 text-white/40' />
						</div>
					)}
					<div className='mt-6 text-center'>
						<h1 className='truncate text-2xl font-extrabold tracking-tight'>{now ? now.title : searching ? '搜索结果' : PLAYLISTS.find(p => p.id === playlistId)?.name}</h1>
						<p className='mt-1 truncate text-sm font-semibold text-white/60'>
							{now ? now.author : loading ? '加载中…' : error || `共 ${songs.length} 首，点播放列表选一首`}
						</p>
					</div>

					<div className='mt-6'>
						<input
							type='range'
							min={0}
							max={duration || 0}
							step={0.1}
							value={progress}
							onChange={e => {
								if (audioRef.current) audioRef.current.currentTime = Number(e.target.value)
							}}
							className='h-1 w-full accent-white'
						/>
						<div className='mt-1.5 flex justify-between text-[11px] font-bold text-white/70 tabular-nums'>
							<span>{fmt(progress)}</span>
							<span>-{fmt(Math.max(0, duration - progress))}</span>
						</div>
					</div>

					<div className='mt-4 flex items-center justify-center gap-6'>
						<button onClick={() => setShuffle(v => !v)} className={clsx('transition hover:scale-110 active:scale-95', shuffle ? 'text-white' : 'text-white/40')} aria-label='随机播放'>
							<Shuffle className='h-5 w-5' />
						</button>
						<button onClick={() => current > 0 && play(current - 1)} className='transition hover:scale-110 active:scale-95' aria-label='上一首'>
							<SkipBack className='h-9 w-9 fill-current' />
						</button>
						<button
							onClick={() => {
								const audio = audioRef.current
								if (!audio) return
								if (!now && songs.length) play(0)
								else if (playing) audio.pause()
								else audio.play().catch(() => {})
							}}
							className='grid h-[72px] w-[72px] place-items-center transition hover:scale-105 active:scale-95'
							aria-label='播放/暂停'>
							{loading ? <Loader2 className='h-10 w-10 animate-spin' /> : playing ? <Pause className='h-12 w-12 fill-current' /> : <Play className='ml-1 h-12 w-12 fill-current' />}
						</button>
						<button onClick={next} className='transition hover:scale-110 active:scale-95' aria-label='下一首'>
							<SkipForward className='h-9 w-9 fill-current' />
						</button>
						<button onClick={() => setRepeatOne(v => !v)} className={clsx('relative transition hover:scale-110 active:scale-95', repeatOne ? 'text-white' : 'text-white/40')} aria-label='单曲循环'>
							<Repeat className='h-5 w-5' />
							{repeatOne && <span className='absolute -top-1.5 -right-2 text-[9px] font-bold'>1</span>}
						</button>
					</div>
				</section>

				<section className='relative hidden min-h-0 lg:block'>
					<div ref={lyricBoxRef} className='h-[70vh] overflow-y-auto pr-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
						{lyrics.length === 0 ? (
							<p className='pt-[30vh] text-2xl font-bold text-white/40'>{now ? '暂无歌词' : '选一首歌，歌词会在这里滚动'}</p>
						) : (
							<div className='py-[32vh]'>
								{lyrics.map((line, i) => (
									<p
										key={i}
										onClick={() => {
											if (audioRef.current) audioRef.current.currentTime = line.time
										}}
										className={clsx(
											'cursor-pointer py-2 text-[28px] leading-snug font-extrabold transition-all duration-500',
											i === activeLyric ? 'text-white' : 'text-white/35 blur-[0.6px] hover:text-white/70'
										)}>
										{line.text}
									</p>
								))}
							</div>
						)}
					</div>
				</section>
			</main>

			<button
				onClick={() => setShowList(v => !v)}
				className={clsx(
					'absolute right-5 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 grid h-11 w-11 place-items-center rounded-full backdrop-blur transition active:scale-95',
					showList ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'
				)}
				aria-label='播放列表'>
				<ListMusic className='h-5 w-5' />
			</button>

			{showList && (
				<aside className='absolute top-0 right-0 z-30 flex h-full w-[min(400px,92vw)] flex-col bg-black/55 backdrop-blur-2xl'>
					<div className='flex items-center justify-between px-5 pt-5 pb-3'>
						<div>
							<div className='text-base font-bold'>{searching ? '搜索结果' : PLAYLISTS.find(p => p.id === playlistId)?.name}</div>
							<div className='text-xs text-white/50'>共 {songs.length} 首</div>
						</div>
						<button onClick={() => setShowList(false)} className='grid h-8 w-8 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white' aria-label='关闭列表'>
							<X className='h-4 w-4' />
						</button>
					</div>
					<div ref={listBoxRef} className='min-h-0 flex-1 overflow-y-auto px-3 pb-6'>
						{songs.map((song, i) => (
							<button
								key={i}
								onClick={() => play(i)}
								className={clsx('flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-white/10', i === current && 'bg-white/15')}>
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img src={song.pic} alt='' className='h-11 w-11 shrink-0 rounded-lg bg-white/10 object-cover' loading='lazy' />
								<span className='min-w-0 flex-1'>
									<span className={clsx('block truncate text-sm font-medium', i === current ? 'text-white' : 'text-white/90')}>{song.title}</span>
									<span className='block truncate text-xs text-white/50'>{song.author}</span>
								</span>
								{i === current && playing && <span className='text-white'>♪</span>}
							</button>
						))}
						{loading && (
							<div className='flex items-center gap-2 px-3 py-4 text-sm text-white/60'>
								<Loader2 className='h-4 w-4 animate-spin' /> 加载中…
							</div>
						)}
					</div>
				</aside>
			)}

			<audio
				ref={audioRef}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onTimeUpdate={e => setProgress(e.currentTarget.currentTime)}
				onLoadedMetadata={e => setDuration(e.currentTarget.duration || 0)}
				onEnded={() => {
					if (repeatOne && audioRef.current) {
						audioRef.current.currentTime = 0
						audioRef.current.play().catch(() => {})
					} else next()
				}}
			/>
		</div>
	)
}
