'use client'

import { useEffect, useMemo, useRef } from "react";
import { Reorder, useDragControls } from "motion/react";
import { GripVertical } from "lucide-react";
import { matchesSongQuery, type AppleMusicPlaylist, type AppleMusicSong } from "./lrc";
import { CloseIcon, SearchIcon } from "./icons";
import { cn } from "@/lib/utils";

interface UpNextPanelProps {
  songs: AppleMusicSong[];
  currentIndex: number;
  search: string;
  onSearchChange: (value: string) => void;
  onSelectSong: (index: number) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onClose: () => void;
  playlistName: string;
  className?: string;
  playlists?: AppleMusicPlaylist[];
  activePlaylistId?: string;
  onSelectPlaylist?: (id: string) => void;
  onApiSearch?: (query: string) => void;
}

export default function UpNextPanel({
  songs,
  currentIndex,
  search,
  onSearchChange,
  onSelectSong,
  onReorder,
  onClose,
  playlistName,
  className,
  playlists,
  activePlaylistId,
  onSelectPlaylist,
  onApiSearch,
}: UpNextPanelProps) {
  const filtered = useMemo(() => {
    const entries = songs.map((song, originalIndex) => ({ song, originalIndex }));
    return entries.filter(({ song }) => matchesSongQuery(song, search));
  }, [songs, search]);

  const isCurrentSong = (originalIndex: number) => originalIndex === currentIndex;
  const listRef = useRef<HTMLDivElement>(null);
  const searching = search.trim().length > 0;

  // 拖拽需要稳定 key：按对象身份分配 uid（songs 必须是原对象数组，不能 map 成新对象，
  // 否则 Reorder 追踪不到行、拖一格就断——站点配置歌单列表踩过这个坑）
  const uidMap = useRef(new WeakMap<AppleMusicSong, number>());
  const uidSeq = useRef(0);
  const rowKey = (song: AppleMusicSong) => {
    let uid = uidMap.current.get(song);
    if (uid === undefined) {
      uid = ++uidSeq.current;
      uidMap.current.set(song, uid);
    }
    return uid;
  };

  // 列表（关闭后）重新打开时，自动定位到当前播放的歌曲，避免每次都从第一首开始找
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const current = list.querySelector<HTMLElement>('[data-current="true"]');
    if (!current) return;
    const listRect = list.getBoundingClientRect();
    const itemRect = current.getBoundingClientRect();
    list.scrollTop += itemRect.top + itemRect.height / 2 - (listRect.top + listRect.height / 2);
  }, []);

  // Reorder 每次跨格回调新顺序；反推出被拖歌曲的 from/to 交给引擎单次移动
  const handleReorder = (reordered: AppleMusicSong[]) => {
    let first = -1;
    let last = -1;
    for (let i = 0; i < songs.length; i++) {
      if (reordered[i] !== songs[i]) {
        if (first === -1) first = i;
        last = i;
      }
    }
    if (first === -1) return;
    // 向下拖：原 first 处的歌落到 last；向上拖：原 last 处的歌落到 first
    if (reordered[last] === songs[first]) onReorder(first, last);
    else onReorder(last, first);
  };

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-3xl border border-white/15 bg-black/60 text-white shadow-2xl backdrop-blur-2xl",
        className,
      )}
    >
      <header className="am-noselect flex items-center justify-between gap-2 px-5 pt-5 pb-3">
        <div>
          <h2 className="text-base font-extrabold tracking-wide">继续播放</h2>
          <p className="mt-0.5 text-[11px] text-white/45">来自{playlistName} · {songs.length} 首</p>
        </div>
        <button
          type="button"
          aria-label="关闭播放列表"
          onClick={onClose}
          className="grid h-8 w-8 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      {/* 歌单选择 */}
      {playlists && playlists.length > 0 && (
        <div className="am-noselect hide-scrollbar flex shrink-0 gap-2 overflow-x-auto px-5 pb-3">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => onSelectPlaylist?.(pl.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition-colors active:scale-95",
                pl.id === activePlaylistId
                  ? "bg-white font-semibold text-black"
                  : "bg-white/10 text-white/80 hover:bg-white/20 hover:text-white",
              )}
            >
              {pl.name}
            </button>
          ))}
        </div>
      )}

      {/* 搜索：输入过滤当前列表，回车走 API 全网搜索 */}
      <div className="shrink-0 px-5 pb-3">
        <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/10 px-3 py-2">
          <SearchIcon className="h-3.5 w-3.5 shrink-0 text-white/50" />
          <input
            type="text" inputMode="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && search.trim()) onApiSearch?.(search.trim());
            }}
            placeholder="搜索歌曲、歌手（回车全网搜索）"
            autoComplete="off"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/40"
          />
        </div>
      </div>

      {/* 歌曲列表：拖拽排序照站点配置歌单列表（motion Reorder + 右侧手柄），搜索过滤时禁用拖拽 */}
      <div ref={listRef} className="am-queue-list am-noselect custom-music-scroll flex-1 overflow-y-auto px-3 pb-4" onDragStart={e => e.preventDefault()}>
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 px-4 py-10 text-center text-sm text-white/40">
            没有找到匹配的歌曲
          </div>
        ) : searching ? (
          <ul className="space-y-1">
            {filtered.map(({ song, originalIndex }) => (
              <SongRow
                key={rowKey(song)}
                song={song}
                isActive={isCurrentSong(originalIndex)}
                draggable={false}
                onSelect={() => onSelectSong(originalIndex)}
              />
            ))}
          </ul>
        ) : (
          <Reorder.Group axis="y" values={songs} onReorder={handleReorder} className="space-y-1">
            {songs.map((song, index) => (
              <SongRow
                key={rowKey(song)}
                song={song}
                isActive={isCurrentSong(index)}
                draggable
                onSelect={() => onSelectSong(index)}
              />
            ))}
          </Reorder.Group>
        )}
      </div>
    </div>
  );
}
interface SongRowProps {
  song: AppleMusicSong;
  isActive: boolean;
  draggable: boolean;
  onSelect: () => void;
}

/* 行 UI：右侧 GripVertical 手柄拖拽（44px 触控区），点歌曲本体播放 */
function SongRow({ song, isActive, draggable, onSelect }: SongRowProps) {
  const dragControls = useDragControls();
  const content = (
    <>
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
      >
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white/10">
          {song.cover ? (
            <img src={song.cover} alt="" aria-hidden className="h-full w-full object-cover" draggable={false} />
          ) : (
            <span className="block h-full w-full bg-white/5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-base font-semibold leading-tight", isActive ? "text-white" : "text-white/85")}>
            {song.title || "Unknown Title"}
          </p>
          <p className="mt-1 truncate text-sm text-white/45">{song.artist || "Unknown Artist"}</p>
        </div>
      </button>
      {draggable ? (
        <button
          type="button"
          onPointerDown={(e) => dragControls.start(e)}
          title="按住拖拽排序"
          aria-label="拖拽排序"
          className="am-noselect flex h-11 w-11 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-xl text-white/35 transition-colors hover:bg-white/10 hover:text-white/70 active:cursor-grabbing"
        >
          <GripVertical className="h-5 w-5" />
        </button>
      ) : (
        <span className="w-11 shrink-0" aria-hidden />
      )}
    </>
  );
  const rowClass = cn(
    "am-noselect relative flex items-center gap-1 rounded-xl border-b border-white/10 px-1.5 py-3.5 transition-colors",
    isActive ? "bg-white/10" : "hover:bg-white/5",
  );
  if (!draggable) {
    return (
      <li data-current={isActive ? "true" : "false"} className={rowClass}>
        {content}
      </li>
    );
  }
  return (
    <Reorder.Item
      value={song}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.01, boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)", zIndex: 20 }}
      transition={{ type: "spring", stiffness: 460, damping: 34 }}
      data-current={isActive ? "true" : "false"}
      className={rowClass}
    >
      {content}
    </Reorder.Item>
  );
}
