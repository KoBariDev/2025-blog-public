'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { LyricPlayer, BackgroundRender, type LyricPlayerRef } from "@applemusic-like-lyrics/react";
import type { LyricLine } from "@applemusic-like-lyrics/core";
import "@applemusic-like-lyrics/core/style.css";

import {
  coverForTexture,
  durationMsOf,
  fetchLyricLines,
  highResCoverOf,
  LYRIC_OPTIMIZE_OPTIONS,
  LYRIC_POS_X_SPRING as POS_X_SPRING,
  LYRIC_POS_Y_SPRING as POS_Y_SPRING,
  LYRIC_SCALE_SPRING as SCALE_SPRING,
  snapLyricToTime,
  type AppleMusicPlaylist,
  type AppleMusicSong,
} from "./lrc";
import {
  CloseIcon,
  PauseIcon,
  PlayIcon,
  RepeatIcon,
  SequenceIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
  VolumeIcon,
} from "./icons";
import ProgressBar from "./ProgressBar";
import UpNextPanel from "./UpNextPanel";
import { cn } from "@/lib/utils";

interface MusicEngine {
  playlist: AppleMusicSong[];
  currentIndex: number;
  isPlaying: boolean;
  isShuffle: boolean;
  repeatMode: "all" | "one" | "off";
  activePlaylistId?: string;
  audio: HTMLAudioElement;
  loadSong: (index: number, autoPlay?: boolean) => void;
  togglePlay: () => void;
  prevSong: () => void;
  nextSong: (auto?: boolean) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  reorderPlaylist: (fromIndex: number, toIndex: number) => void;
}

interface AppleMusicPlayerProps {
  /** 浏览中的歌单列表（切歌单只换它，不打断播放） */
  list: AppleMusicSong[];
  browsePlaylistId?: string;
  queuePlaylistId?: string;
  onPlayBrowseSong?: (index: number) => void;
  playlists: AppleMusicPlaylist[];
  playlistCounts: Record<string, number>;
  playlistSongs: Record<string, AppleMusicSong[]>;
  onClose?: () => void;
  onSelectPlaylist?: (id: string) => void;
  onApiSearch?: (query: string) => void;
}

const FALLBACK_COVER = "/favicon.png";

/* LYRIC_STYLE 必须是模块级常量（原因见 lrc.ts 共享配置注释） */

const LYRIC_STYLE = {
  "--amll-lp-color": "var(--am-lp-fg)",
  "--amll-lp-font-size": "clamp(28px, min(3.2vw, 5.6vh), 72px)",
} as CSSProperties;

/* 移动端歌词视图：无操作这么久后自动隐藏下方播放控制（参考 Apple Music 歌词页） */
const CONTROLS_HIDE_MS = 4000;

/* Apple 歌词按钮的字形（来自 music.apple.com 的 lyrics-button） */
const LYRIC_GLYPH_PATH =
  "M17.347 62.821c1.254 0 2.21-.572 3.705-1.933L31.78 51.26h18.443C58.943 51.26 64 46.13 64 37.504V14.956C64 6.33 58.944 1.179 50.223 1.179H13.777C5.057 1.179 0 6.322 0 14.956v22.548C0 46.137 5.27 51.26 13.456 51.26h.994v8.327c0 1.97 1.095 3.235 2.897 3.235zm-.108-39.64c0-3.71 2.79-6.37 6.53-6.37 4.18 0 6.89 3.383 6.89 7.694 0 7.102-5.871 11.086-9.19 11.086-.917 0-1.596-.593-1.596-1.43 0-.742.387-1.242 1.403-1.474 2.4-.587 4.629-2.31 5.53-4.606h-.407c-.823.983-2.108 1.318-3.512 1.318-3.417 0-5.648-2.669-5.648-6.217zm16.387 0c0-3.71 2.77-6.37 6.508-6.37 4.18 0 6.912 3.383 6.912 7.694 0 7.102-5.871 11.086-9.179 11.086-.928 0-1.617-.593-1.617-1.43 0-.742.39-1.242 1.392-1.474 2.436-.587 4.654-2.31 5.551-4.606h-.407c-.823.983-2.108 1.318-3.523 1.318-3.405 0-5.637-2.669-5.637-6.217z";

/* 隐藏歌词时显示的图标（Apple 歌词按钮） */
const LYRIC_CLOSED_GLYPH_PATH =
  "m9.67 13.982-2.43 2.474c-.472.471-.79.675-1.145.675-.479 0-.623-.314-.623-1.012v-2.137H5.26c-1.406 0-1.915-.146-2.429-.42a2.88 2.88 0 0 1-1.192-1.192c-.274-.514-.421-1.024-.421-2.429V6.464c0-1.405.147-1.915.421-2.428a2.87 2.87 0 0 1 1.192-1.192c.514-.275 1.023-.421 2.429-.421h7.68c1.406 0 1.915.146 2.429.421a2.86 2.86 0 0 1 1.192 1.192c.274.513.421 1.023.421 2.428v3.477c0 1.405-.147 1.915-.421 2.429a2.87 2.87 0 0 1-1.192 1.192c-.514.274-1.023.42-2.429.42zm-.974-.957c.257-.261.608-.408.974-.408h3.27c1.076 0 1.426-.068 1.785-.26q.412-.22.631-.632c.192-.358.26-.709.26-1.784V6.464c0-1.075-.068-1.426-.26-1.784a1.5 1.5 0 0 0-.631-.631c-.359-.192-.709-.26-1.785-.26H5.26c-1.075 0-1.425.068-1.785.26a1.5 1.5 0 0 0-.631.631c-.192.358-.26.709-.26 1.784v3.477c0 1.075.068 1.426.26 1.784q.22.413.631.632c.36.192.71.26 1.785.26h.212c.754 0 1.365.611 1.365 1.365v.934zM5.422 8.01c0-.821.67-1.383 1.554-1.383.976 0 1.599.726 1.599 1.634 0 1.73-1.46 2.084-2.242 2.084-.222 0-.381-.148-.381-.329 0-.173.084-.294.372-.364.502-.12 1.005.028 1.274-.491h-.056c-.185.208-.483.242-.771.242-.837 0-1.349-.614-1.349-1.393m4.204 0c0-.821.669-1.383 1.553-1.383.976 0 1.6.726 1.6 1.634 0 1.73-1.46 2.084-2.242 2.084-.223 0-.381-.148-.381-.329 0-.173.084-.294.372-.364.502-.12 1.004.028 1.274-.491h-.056c-.186.208-.483.242-.772.242-.837 0-1.348-.614-1.348-1.393";

function getEngine(): MusicEngine | undefined {
  return (window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const min = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${min}:${s.toString().padStart(2, "0")}`;
}

export default function AppleMusicPlayer({
  list,
  browsePlaylistId,
  queuePlaylistId,
  onPlayBrowseSong,
  playlists,
  onClose,
  onSelectPlaylist,
  onApiSearch,
}: AppleMusicPlayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lyricPlayerRef = useRef<LyricPlayerRef>(null);

  const lastTimeRef = useRef(-1);
  const lastDurationRef = useRef(-1);
  const songKeyRef = useRef<string>("");
  const lyricReqRef = useRef<AbortController | null>(null);
  const draggingRef = useRef(false);
  const playingRefCurrentRef = useRef(false);
  const indexRefCurrentRef = useRef(0);
  const lastSentTimeRef = useRef(-1);
  const lyricScrollSnapRef = useRef<number | null>(null);
  const lyricsBeforeQueueRef = useRef(true);

  const [index, setIndex] = useState(0);
  const [song, setSong] = useState<AppleMusicSong>(list[0] ?? {
    url: "",
    cover: "",
    title: "",
    artist: "",
  });
  const [songs, setSongs] = useState<AppleMusicSong[]>(list);
  const [playlistId, setPlaylistId] = useState("all");
  // 浏览列表变化（切歌单/搜索/后台刷新）只换展示，不动播放
  useEffect(() => { setSongs(list); }, [list]);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<"all" | "one" | "off">("all");
  const [volume, setVolume] = useState(1);
  /* 音量拖拽中的最新值：拖动时只写 audio.volume，松手才 setVolume，
   * 避免每次 pointermove 重渲染整个播放器（歌词/列表）拖慢滑块 */
  const volumeDragRef = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [lyricLines, setLyricLines] = useState<LyricLine[] | null>(null);
  const [lyricsState, setLyricsState] = useState<"idle" | "loading" | "ready" | "none">("idle");

  const [queueOpen, setQueueOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showLyrics, setShowLyrics] = useState(true);

  /* 移动端歌词视图控制区自动隐藏：播放中无操作 CONTROLS_HIDE_MS 后淡出，
   * 轻点屏幕唤回；播放/列表视图与桌面端不隐藏，暂停时保持可见 */
  /* 首帧就按真实视口初始化：否则 LyricPlayer 先以桌面 alignPosition=0.4 布局，
   * 而 amll 的 setAlignPosition 只存值不重排，要等下一句歌词才生效，看起来像没改 */
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
  );
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);
  const tapRef = useRef<{ x: number; y: number; t: number; wasHidden: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const autoHideControls = isMobileViewport && showLyrics && !queueOpen;
  const controlsHidden = autoHideControls && !controlsVisible;

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      /* 正在拖进度条时不隐藏，延后重试 */
      if (draggingRef.current) {
        scheduleHideControls();
        return;
      }
      setControlsVisible(false);
    }, CONTROLS_HIDE_MS);
  }, []);

  /* 显示控制区并重新计时（任何操作都调用） */
  const pokeControls = useCallback(() => {
    setControlsVisible(true);
    if (autoHideControls && playing) scheduleHideControls();
  }, [autoHideControls, playing, scheduleHideControls]);

  useEffect(() => {
    if (!autoHideControls || !playing) {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
      setControlsVisible(true);
      return;
    }
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    };
  }, [autoHideControls, playing, scheduleHideControls]);

  /* alignPosition/容器高度变化（视口切换、控制区隐藏/唤回）后强制重排歌词，
   * setAlignPosition 本身不触发布局，不重排当前句会停在旧位置 */
  useEffect(() => {
    const t = window.setTimeout(() => {
      lyricPlayerRef.current?.lyricPlayer?.calcLayout();
    }, 60);
    return () => window.clearTimeout(t);
  }, [isMobileViewport, controlsHidden, showLyrics, queueOpen]);

  /* 切歌单：只浏览不切歌，同时自动打开列表视图让用户立刻看到该歌单歌曲 */
  const handleSelectPlaylist = useCallback((id: string) => {
    if (!queueOpen) lyricsBeforeQueueRef.current = showLyrics;
    setShowLyrics(false);
    setQueueOpen(true);
    onSelectPlaylist?.(id);
  }, [onSelectPlaylist, queueOpen, showLyrics]);

  const loadLyricsFor = useCallback(async (current: AppleMusicSong) => {
    lyricReqRef.current?.abort();
    const controller = new AbortController();
    lyricReqRef.current = controller;

    if (!current.url && !current.lrc) {
      setLyricLines(null);
      setLyricsState("none");
      return;
    }

    setLyricLines(null);
    setLyricsState("loading");

    const lines = await fetchLyricLines(current, controller.signal);
    if (controller.signal.aborted) return;
    const currentSong = getEngine()?.playlist[getEngine()?.currentIndex ?? -1];
    if (currentSong?.url !== current.url && currentSong?.lrc !== current.lrc) return;

    if (lines && lines.length > 0) {
      setLyricLines(lines);
      setLyricsState("ready");
    } else {
      setLyricLines(null);
      setLyricsState("none");
    }
  }, []);

  /** 当引擎的歌曲改变时同步 UI 状态 */
  const syncSong = useCallback(
    (eng: MusicEngine) => {
      const current = eng.playlist[eng.currentIndex];
      if (!current) return;
      setIndex(eng.currentIndex);
      setSong(current);
      const key = current.url || current.lrc || `${current.title}-${current.artist}`;
      if (key !== songKeyRef.current) {
        songKeyRef.current = key;
        void loadLyricsFor(current);
      }
      setShuffle(eng.isShuffle);
      setRepeat(eng.repeatMode);
      setPlaying(!eng.audio.paused);
      setPlaylistId(eng.activePlaylistId ?? "all");
    },
    [loadLyricsFor],
  );

  useEffect(() => {
    const eng = getEngine();
    if (eng) {
      setSongs(list);
      setPlaylistId(eng.activePlaylistId ?? "all");
      setVolume(eng.audio.volume);
      syncSong(eng);
    }

    let raf = 0;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const engine = getEngine();
      if (!engine || !engine.audio) return;

      const audio = engine.audio;

      // 同步歌曲变化（用于 client:only 初始挂载及事件兜底）
      if (songKeyRef.current === "") {
        syncSong(engine);
      }

      // 逐帧推进 AMLL 歌词动画（仅在毫秒变化时推进，避免无意义的重复写入）
      const amll = lyricPlayerRef.current?.lyricPlayer;
      if (amll) {
        const ms = Math.round(Math.max(0, audio.currentTime) * 1000);
        if (ms !== lastSentTimeRef.current) {
          lastSentTimeRef.current = ms;
          amll.setCurrentTime(ms);
        }

        // 已唱行不隐藏：保持 AMLL 原生呈现，与下方待唱行同样的亮度，
        // 只按距离轻微模糊，上下对称（不要再加淡出类把已唱行藏掉）
      }

      // 节流更新播放时间显示
      if (Math.abs(audio.currentTime - lastTimeRef.current) >= 0.25) {
        lastTimeRef.current = audio.currentTime;
        setTime(audio.currentTime);
      }
      const dur = audio.duration;
      if (Number.isFinite(dur) && Math.abs(dur - lastDurationRef.current) >= 1) {
        lastDurationRef.current = dur;
        setDuration(dur);
      }

      // 播放状态兜底
      const nowPlaying = !audio.paused;
      if (nowPlaying !== playingRefCurrentRef.current) {
        playingRefCurrentRef.current = nowPlaying;
        setPlaying(nowPlaying);
      }
      if (engine.currentIndex !== indexRefCurrentRef.current) {
        indexRefCurrentRef.current = engine.currentIndex;
        syncSong(engine);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [list, syncSong]);

  useEffect(() => {
    const eng = getEngine();
    if (eng) {
      playingRefCurrentRef.current = !eng.audio.paused;
      indexRefCurrentRef.current = eng.currentIndex;
    }
    return () => {
      lyricReqRef.current?.abort();
    };
  }, []);

  // 全屏占满整个视口：锁定页面滚动、隐藏站点导航栏/迷你播放器等浏览器外壳元素
  useEffect(() => {
    const body = document.body;
    body.classList.add("am-fullscreen-open");
    return () => {
      body.classList.remove("am-fullscreen-open");
    };
  }, []);

  // 引擎事件监听（快速响应）
  useEffect(() => {
    const onSongChange = () => {
      const eng = getEngine();
      if (eng) syncSong(eng);
    };
    const onPlayChange = () => {
      const eng = getEngine();
      if (eng) {
        setPlaying(!eng.audio.paused);
        setPlaylistId(eng.activePlaylistId ?? "all");
        setShuffle(eng.isShuffle);
        setRepeat(eng.repeatMode);
      }
    };
    const onPlaylistChange = () => {
      const eng = getEngine();
      if (eng) syncSong(eng);
    };
    const onControlChange = () => {
      const eng = getEngine();
      if (eng) syncSong(eng);
    };
    window.addEventListener("ryuchan:music:songchange", onSongChange);
    window.addEventListener("ryuchan:music:playchange", onPlayChange);
    window.addEventListener("ryuchan:music:controlchange", onControlChange);
    window.addEventListener("ryuchan:music:playlistchange", onPlaylistChange);
    return () => {
      window.removeEventListener("ryuchan:music:songchange", onSongChange);
      window.removeEventListener("ryuchan:music:playchange", onPlayChange);
      window.removeEventListener("ryuchan:music:controlchange", onControlChange);
      window.removeEventListener("ryuchan:music:playlistchange", onPlaylistChange);
    };
  }, [syncSong]);

  // 用户拖动/滚动歌词后，空闲一段时间自动回弹对齐到当前高亮歌词行
  useEffect(() => {
    const el = lyricPlayerRef.current?.wrapperEl;
    if (!el) return;
    const clear = () => {
      if (lyricScrollSnapRef.current !== null) {
        window.clearTimeout(lyricScrollSnapRef.current);
        lyricScrollSnapRef.current = null;
      }
    };
    const schedule = (delay: number) => {
      clear();
      lyricScrollSnapRef.current = window.setTimeout(() => {
        lyricScrollSnapRef.current = null;
        const amll = lyricPlayerRef.current?.lyricPlayer;
        if (amll) amll.setCurrentTime(amll.getCurrentTime(), true);
      }, delay);
    };
    const onWheel = () => schedule(1400);
    const onTouchMove = () => schedule(1400);
    const onTouchEnd = () => schedule(2000);
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      clear();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  const togglePlay = useCallback(() => {
    getEngine()?.togglePlay();
  }, []);

  const seekTo = useCallback((sec: number) => {
    const eng = getEngine();
    if (!eng?.audio || !Number.isFinite(sec)) return;
    eng.audio.currentTime = Math.max(0, sec);
    /* 点击歌词直接定位：绕过弹簧长距离滚动，立即落到目标行 */
    snapLyricToTime(lyricPlayerRef.current?.lyricPlayer, sec * 1000);
    lastSentTimeRef.current = Math.max(0, Math.round(sec * 1000));
    setTime(sec);
  }, []);

  const selectSong = useCallback((idx: number) => {
    if (onPlayBrowseSong) onPlayBrowseSong(idx);
    else getEngine()?.loadSong(idx, true);
  }, [onPlayBrowseSong]);

  const reorderPlaylist = useCallback((fromIndex: number, toIndex: number) => {
    const eng = getEngine();
    if (!eng || fromIndex === toIndex) return;
    if (browsePlaylistId !== queuePlaylistId) return;
    eng.reorderPlaylist(fromIndex, toIndex);
    setSongs([...eng.playlist]);
    setIndex(eng.currentIndex);
  }, [browsePlaylistId, queuePlaylistId]);

  const toggleShuffle = useCallback(() => {
    const eng = getEngine();
    if (!eng) return;
    eng.toggleShuffle();
    setShuffle(eng.isShuffle);
    setRepeat(eng.repeatMode);
  }, []);

  const toggleRepeat = useCallback(() => {
    const eng = getEngine();
    if (!eng) return;
    eng.toggleRepeat();
    setShuffle(eng.isShuffle);
    setRepeat(eng.repeatMode);
  }, []);

  const handleLyricClick = useCallback(
    (startTime: number) => {
      if (Number.isFinite(startTime)) seekTo(startTime / 1000);
    },
    [seekTo],
  );

  const handleLyricLineClick = useCallback(
    (e: { line: { getLine: () => { startTime: number } } }) => {
      handleLyricClick(e.line.getLine().startTime);
    },
    [handleLyricClick],
  );

  const progress = duration > 0 ? time / duration : 0;
  const fallbackDuration = duration > 0 ? duration : (durationMsOf(song) / 1000);
  const displayDuration = fallbackDuration > 0 ? fallbackDuration : 0;
  const playlistName = playlists.find((playlist) => playlist.id === (browsePlaylistId ?? playlistId))?.name
    ?? playlists.find((playlist) => playlist.id === "all")?.name
    ?? "全部音乐";

  /* QQ 音乐 CDN 存的封面是 300x300，全屏下会被放大到数百像素而发糊，这里换成高清源 */
  const coverHi = highResCoverOf(song.cover) || FALLBACK_COVER;

  const restoreLyricsAfterQueue = useCallback(() => {
    setQueueOpen(false);
    setShowLyrics(lyricsBeforeQueueRef.current);
  }, []);

  /* 控制区隐藏时轻点屏幕/歌词区唤回；滑动歌词不唤回，
   * 唤回的那次点击不触发歌词行跳转。控制区可见时任何按下都重新计时 */
  const handleRootPointerDown = useCallback(
    (e: React.PointerEvent) => {
      const onCloseBtn = (e.target as Element).closest?.(".am-close-btn");
      tapRef.current = {
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        wasHidden: controlsHidden && !onCloseBtn,
      };
      if (!controlsHidden) pokeControls();
    },
    [controlsHidden, pokeControls],
  );

  const handleRootPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const tap = tapRef.current;
      tapRef.current = null;
      if (!tap?.wasHidden) return;
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      if (moved < 10 && performance.now() - tap.t < 400) {
        suppressClickRef.current = true;
        pokeControls();
      }
    },
    [pokeControls],
  );

  const handleRootClickCapture = useCallback((e: React.MouseEvent) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return createPortal(
    <div
      ref={rootRef}
      onPointerDownCapture={handleRootPointerDown}
      onPointerUpCapture={handleRootPointerUp}
      onClickCapture={handleRootClickCapture}
      className={cn(
        "am-player-root fixed inset-0 z-[999] flex min-h-[100dvh] flex-col overflow-hidden bg-black",
        controlsHidden && "am-controls-hidden",
      )}
    >
      {/* ====== 背景层：Apple「转盘」流体画布 ====== */}
      <div className="dt-platter pointer-events-none absolute inset-0">
        <BackgroundRender
          album={coverForTexture(coverHi)}
          playing={playing}
          flowSpeed={2}
          fps={20}
          renderScale={0.35}
          hasLyric={lyricsState === "ready"}
        />
      </div>
      {/* 前景可读性渐变 */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/50" />

      {/* ====== 顶栏：Apple 把关闭按钮固定在左上角 ====== */}
      <button
        type="button"
        onClick={onClose}
        title="关闭全屏"
        aria-label="关闭全屏"
        className="am-close-btn absolute left-5 top-5 z-20 grid h-9 w-9 place-items-center rounded-full text-[var(--am-fg)]/70 transition-colors hover:bg-white/10 hover:text-[var(--am-fg)] lg:h-8 lg:w-8"
      >
        <CloseIcon className="h-[18px] w-[18px]" />
      </button>
      <div inert={controlsHidden} className="am-view-toggle absolute bottom-[calc(12px+env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-6 md:bottom-5 md:left-auto md:right-5 md:translate-x-0 md:gap-2 lg:bottom-5 lg:right-5">
        <button
          type="button"
          data-testid="lyrics-button"
          aria-label="歌词"
          aria-pressed={showLyrics && !queueOpen}
          title={showLyrics ? "隐藏歌词" : "显示歌词"}
          onClick={() => {
            if (queueOpen) {
              setQueueOpen(false);
              setShowLyrics(true);
            } else {
              setShowLyrics((v) => !v);
            }
          }}
          className={cn(
            "grid h-11 w-11 place-items-center rounded-full transition-colors md:h-10 md:w-10 lg:h-10 lg:w-10",
            showLyrics && !queueOpen
              ? "bg-white/15 text-[var(--am-fg)]"
              : "text-[var(--am-fg)]/70 hover:bg-white/10 hover:text-[var(--am-fg)]",
          )}
        >
          {showLyrics ? (
            <svg
              data-testid="invertible-mask-svg"
              className="pointer-events-none"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 36 36"
              width={36}
              height={36}
              role="presentation"
            >
              <mask data-testid="invertible-mask" id="am-lyrics-mask">
                <rect width="100%" height="100%" fill="white" />
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 64 64"
                  width={24}
                  height={24}
                  x={6}
                  y={6}
                  fill="black"
                >
                  <path d={LYRIC_GLYPH_PATH} />
                </svg>
              </mask>
              <rect data-testid="invertible-mask-rect" width="100%" height="100%" rx="18" fill="currentColor" mask="url(#am-lyrics-mask)" />
            </svg>
          ) : (
            <svg
              data-testid="lyrics-glyph"
              className="pointer-events-none h-[26px] w-[26px]"
              xmlns="http://www.w3.org/2000/svg"
              xmlSpace="preserve"
              fillRule="evenodd"
              strokeLinejoin="round"
              strokeMiterlimit={2}
              clipRule="evenodd"
              viewBox="0 0 18 18"
              role="presentation"
            >
              <path fill="currentColor" d={LYRIC_CLOSED_GLYPH_PATH} />
            </svg>
          )}
        </button>
        <button
          type="button"
          aria-label="播放"
          aria-pressed={!showLyrics && !queueOpen}
          title="播放"
          onClick={() => {
            setQueueOpen(false);
            setShowLyrics(false);
          }}
          className={cn(
            "am-view-playback grid h-11 w-11 place-items-center rounded-full transition-colors md:h-10 md:w-10 lg:h-10 lg:w-10",
            !showLyrics && !queueOpen
              ? "bg-white/15 text-[var(--am-fg)]"
              : "text-[var(--am-fg)]/70 hover:bg-white/10 hover:text-[var(--am-fg)]",
          )}
        >
          <svg className="pointer-events-none h-[26px] w-[26px]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" role="presentation">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => {
            if (queueOpen) {
              restoreLyricsAfterQueue();
              return;
            }
            lyricsBeforeQueueRef.current = showLyrics;
            setShowLyrics(false);
            setQueueOpen(true);
          }}
          aria-label="待播清单"
          aria-expanded={queueOpen}
          data-testid="up-next-button"
          className={cn(
            "grid h-11 w-11 place-items-center rounded-full transition-colors lg:h-10 lg:w-10",
            queueOpen
              ? "bg-white/15 text-white"
              : "text-white/80 hover:bg-white/10 hover:text-white",
          )}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 18 18">
            <path fill="currentColor" d="M2.634 5.537a.906.906 0 1 0 0-1.813.906.906 0 1 0 0 1.813m3.192-.325h9.865a.576.576 0 0 0 .585-.578.58.58 0 0 0-.585-.585H5.826a.574.574 0 0 0-.585.585c0 .325.253.578.585.578M2.634 9.906c.506 0 .91-.404.91-.91a.906.906 0 0 0-.91-.91.906.906 0 0 0-.91.91c0 .506.405.91.91.91m3.192-.325h9.865a.582.582 0 1 0 0-1.162H5.826a.57.57 0 0 0-.585.577c0 .325.253.585.585.585m-3.192 4.694a.91.91 0 1 0-.001-1.82.91.91 0 0 0 0 1.82zm3.192-.332h9.865a.576.576 0 0 0 .585-.577.58.58 0 0 0-.585-.585H5.826a.574.574 0 0 0-.585.585c0 .324.253.577.585.577" />
          </svg>
        </button>
      </div>

      {/* ====== 主体：controls | lyrics 两列网格（参考 Apple 全屏歌词弹层） ====== */}
      <div
        className={cn(
          "am-player-grid relative z-10 mx-auto flex-1",
          !showLyrics && !queueOpen && "am-player-no-lyrics",
          showLyrics && !queueOpen && "am-player-with-lyrics",
          queueOpen && "am-player-with-queue",
        )}
      >
        {/* 左列：artwork / metadata / scrubber / transport / volume */}
        <section className="am-controls-col">
          {/* 封面 + radiosity 光晕 */}
          <div className="am-artwork relative">
            <div className="absolute -inset-x-24 -inset-y-16" aria-hidden>
              <div
                className="h-full w-full"
                style={{
                  background:
                    "radial-gradient(50% 50% at 50% 50%, rgba(255,255,255,0.16), transparent 70%)",
                  filter: "blur(32px)",
                }}
              />
            </div>
            <img
              src={coverHi}
              alt={song.title || "cover"}
              data-paused={!playing}
              className="am-artwork-cover relative aspect-square w-full object-cover ring-1 ring-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]"
              draggable={false}
            />
          </div>

          {/* 歌曲信息 */}
          <div className="am-meta mt-0.5 w-full text-center">
            <h2 className="truncate text-xl font-extrabold tracking-tight md:text-2xl lg:text-[28px]">
              {song.title || "Unknown Title"}
            </h2>
            <p className="mt-1 truncate text-sm font-semibold text-[var(--am-fg)]/60">
              {song.album
                ? `${song.artist || "Unknown Artist"} — ${song.album}`
                : (song.artist || "Unknown Artist")}
            </p>
          </div>

          {/* 进度条（独立一行） + 时长信息（进度条下方一行，两端对齐） */}
          <div inert={controlsHidden} className="am-scrubber w-full">
            <ProgressBar
              value={progress}
              onSeekStart={() => {
                draggingRef.current = true;
              }}
              onSeek={(r) => {
                const eng = getEngine();
                const dur = Number(eng?.audio?.duration) || 0;
                if (dur > 0) {
                  const t = r * dur;
                  setTime(t);
                  lyricPlayerRef.current?.lyricPlayer?.setCurrentTime(Math.max(0, Math.round(t * 1000)), true);
                }
              }}
              onSeekEnd={(r) => {
                draggingRef.current = false;
                const eng0 = getEngine();
                const dur0 = Number(eng0?.audio?.duration) || 0;
                if (eng0?.audio && dur0 > 0) eng0.audio.currentTime = r * dur0;
                /* 拖完进度条直接定位歌词，不等弹簧长距离滚动 */
                const eng = getEngine();
                if (eng?.audio) snapLyricToTime(lyricPlayerRef.current?.lyricPlayer, eng.audio.currentTime * 1000);
              }}
            />
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold text-[var(--am-fg)]/80 tabular-nums">
              <span>{formatTime(time)}</span>
              <span>
                {displayDuration > 0 && time <= displayDuration
                  ? `-${formatTime(displayDuration - time)}`
                  : (displayDuration > 0 ? formatTime(displayDuration) : "")}
              </span>
            </div>
          </div>

          {/* 控制按钮 */}
          <div inert={controlsHidden} className="am-transport flex items-center gap-5 md:gap-6">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="随机播放"
              aria-pressed={shuffle}
              title={shuffle ? "随机播放：开" : "随机播放"}
              className={cn(
                "grid h-9 w-16 place-items-center rounded-full transition-[background-color,color,transform] duration-150 hover:scale-105 active:scale-95",
                shuffle
                  ? "bg-white text-black shadow-[0_0_24px_rgba(255,255,255,0.55)]"
                  : "text-white/35 hover:bg-white/10 hover:text-white/70",
              )}
            >
              <ShuffleIcon className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => getEngine()?.prevSong()}
              aria-label="上一首"
              className="grid h-10 w-10 place-items-center rounded-full transition-transform hover:scale-110 active:scale-95"
            >
              <SkipBackIcon className="h-10 w-11" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "暂停" : "播放"}
              className="grid h-16 w-16 place-items-center transition-transform hover:scale-105 active:scale-95 md:h-[72px] md:w-[72px]"
            >
              {playing ? (
                <PauseIcon className="h-10 w-11 md:h-11 md:w-12" />
              ) : (
                <PlayIcon className="ml-0.5 h-10 w-11 md:h-11 md:w-12" />
              )}
            </button>

            <button
              type="button"
              onClick={() => getEngine()?.nextSong(false)}
              aria-label="下一首"
              className="grid h-10 w-10 place-items-center rounded-full transition-transform hover:scale-110 active:scale-95"
            >
              <SkipForwardIcon className="h-10 w-11" />
            </button>

            <button
              type="button"
              onClick={toggleRepeat}
              aria-label={repeat === "off" ? "顺序播放" : repeat === "all" ? "列表循环" : "单曲循环"}
              aria-pressed={!shuffle}
              title={shuffle ? "点按切换到右侧模式" : repeat === "off" ? "顺序播放（点按切换列表循环）" : repeat === "all" ? "列表循环（点按切换单曲循环）" : "单曲循环（点按切换顺序播放）"}
              className={cn(
                "relative grid h-9 w-16 place-items-center rounded-full transition-[background-color,color,transform] duration-150 hover:scale-105 active:scale-95",
                !shuffle
                  ? "bg-white text-black shadow-[0_0_24px_rgba(255,255,255,0.55)]"
                  : "text-white/35 hover:bg-white/10 hover:text-white/70",
              )}
            >
              {repeat === "off" ? <SequenceIcon className="h-[18px] w-[18px]" /> : <RepeatIcon className="h-[18px] w-[18px]" />}
              {repeat === "one" && (
                <span className="absolute right-0 top-0 grid h-4 w-4 place-items-center rounded-full bg-black text-[9px] font-black leading-none text-white ring-1 ring-white/60">
                  1
                </span>
              )}
            </button>
          </div>

          {/* 音量：与上方进度条同宽、同列对齐；轨道与进度条同高 */}
          <div className="am-volume mt-2 flex w-full items-center gap-2">
            <VolumeIcon className="h-4 w-4 shrink-0 opacity-60" />
            <ProgressBar
              className="flex-1"
              value={volume}
              onSeek={(r) => {
                volumeDragRef.current = r;
              }}
              onSeekEnd={(r) => {
                const eng = getEngine();
                if (eng?.audio) eng.audio.volume = r;
                setVolume(r);
                volumeDragRef.current = null;
              }}
            />
          </div>
        </section>

        {/* 右列：待播列表优先，其次显示歌词 */}
        {queueOpen ? (
          <section className="am-queue-col">
            <UpNextPanel
              songs={songs}
              currentIndex={browsePlaylistId === queuePlaylistId ? index : -1}
              search={search}
              onSearchChange={setSearch}
              onSelectSong={selectSong}
              onReorder={reorderPlaylist}
              onClose={restoreLyricsAfterQueue}
              playlistName={playlistName}
              playlists={playlists}
              activePlaylistId={browsePlaylistId ?? playlistId}
              onSelectPlaylist={handleSelectPlaylist}
              onApiSearch={onApiSearch}
              className="am-queue-panel h-full w-full"
            />
          </section>
        ) : showLyrics && (
          <section className="am-lyrics-col">
          <div className="am-lyrics-inner h-full w-full">
            <LyricPlayer
              ref={lyricPlayerRef}
              lyricLines={lyricLines ?? undefined}
              playing={playing}
              /* 移动端当前句顶边对齐、紧跟封面行下方（参考 Apple Music 歌词页）：
               * 默认 center 锚点下，长句（原文+译文折行）高度大，中心贴近容器顶部时
               * 首行会被容器上沿/渐隐蒙版切掉；top 锚点与句高无关，长短句都不遮挡，
               * 上方也不留大片空白。桌面保持 center + 0.4 */
              alignAnchor={isMobileViewport ? "top" : "center"}
              alignPosition={isMobileViewport ? 0.02 : 0.4}
              wordFadeWidth={0.6}
              enableSpring
              enableBlur
              enableScale
              linePosYSpringParams={POS_Y_SPRING}
              linePosXSpringParams={POS_X_SPRING}
              lineScaleSpringParams={SCALE_SPRING}
              onLyricLineClick={handleLyricLineClick}
              optimizeOptions={LYRIC_OPTIMIZE_OPTIONS}
              className="h-full w-full px-4 lg:px-8"
              style={LYRIC_STYLE}
            />

            {/* 歌词占位状态 */}
            {lyricsState !== "ready" && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="flex flex-col items-center gap-3 px-6 text-center">
                  <div
                    className={cn(
                      "text-sm font-bold tracking-wide opacity-70",
                      lyricsState === "loading" && "animate-pulse",
                    )}
                  >
                    {lyricsState === "loading" && "正在加载歌词…"}
                    {lyricsState === "none" && "纯音乐，请您欣赏"}
                    {lyricsState === "idle" && "暂无歌词"}
                  </div>
                </div>
              </div>
            )}
          </div>
          </section>
        )}
      </div>
      </div>,
    document.body,
  );
}