import siteContent from '@/config/site-content.json'
import { DEFAULT_THEME_ID, THEME_PRESETS, getThemePreset, type ThemeId } from '@/config/themes'

/**
 * RSS 浏览器美化页的共享设计（样式 / 脚本 / 主题切换）。
 * 两种渲染共用同一套：/rss.xml 内容协商给浏览器返回的 HTML，
 * 以及 /rss.xsl 给支持 XSLT 的浏览器用的样式表。
 * iOS Safari 不对 application/rss+xml 应用 XSLT，所以 HTML 直出是主路径。
 */

// 卡片圆角跟随各主题（与 giscus 评论样式一致）
const THEME_RADIUS: Record<ThemeId, string> = {
	'glass-sky': '24px',
	'glass-spring': '24px',
	'lotus-moonlight': '22px 7px',
	'monochrome-grid': '6px',
	'bamboo-ink': '3px',
	'penguin-ice': '28px',
	'liquid-glass': '32px'
}

// brand 底上的文字色：浅色 brand（荷塘薄荷/晴空/春暖/企鹅冰蓝）用深字，深色 brand 用白字
const THEME_ON_BRAND: Record<ThemeId, string> = {
	'glass-sky': '#0b3a44',
	'glass-spring': '#07332c',
	'lotus-moonlight': '#092f38',
	'monochrome-grid': '#ffffff',
	'bamboo-ink': '#ffffff',
	'penguin-ice': '#0d3550',
	'liquid-glass': '#ffffff'
}

const themeVars = THEME_PRESETS.map(preset => {
	const t = preset.tokens
	return `html[data-theme='${preset.id}']{--brand:${t.colorBrand};--brand2:${t.colorBrandSecondary};--primary:${t.colorPrimary};--secondary:${t.colorSecondary};--bg:${t.colorBg};--border:${t.colorBorder};--card:${t.colorCard};--article:${t.colorArticle};--radius:${THEME_RADIUS[preset.id]};--on-brand:${THEME_ON_BRAND[preset.id]}}`
}).join('\n')

export const rssThemeButtons = THEME_PRESETS.map(
	preset => `<button type="button" class="theme-btn" data-set-theme="${preset.id}">${preset.name}</button>`
).join('')

const css = `
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;background:var(--bg);color:var(--primary);min-height:100vh}
a{color:inherit;text-decoration:none}
.wrap{max-width:860px;margin:0 auto;padding:48px 20px 64px}
.hero{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:36px 36px 28px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--brand);border:1px solid var(--border);border-radius:9999px;padding:4px 12px}
h1{margin:16px 0 8px;font-size:32px;line-height:1.25}
.desc{margin:0;color:var(--secondary);line-height:1.7}
.feed-url{display:flex;gap:10px;margin-top:22px;flex-wrap:wrap}
.feed-url code{flex:1;min-width:220px;background:var(--article);border:1px solid var(--border);border-radius:calc(var(--radius) / 2);padding:10px 14px;font-size:13px;overflow-x:auto;white-space:nowrap;color:var(--secondary)}
.btn{border:1px solid var(--border);background:var(--brand);color:var(--on-brand);border-radius:9999px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer}
.btn:hover{filter:brightness(1.08)}
.hint{margin:14px 0 0;font-size:13px;color:var(--secondary);line-height:1.7}
.themes{display:flex;gap:8px;flex-wrap:wrap;margin-top:20px}
.theme-btn{border:1px solid var(--border);background:transparent;color:var(--secondary);border-radius:9999px;padding:5px 14px;font-size:13px;cursor:pointer}
.theme-btn.active{background:var(--brand);color:var(--on-brand);border-color:transparent}
.list{display:grid;gap:16px;margin-top:24px}
.card{display:flex;gap:18px;background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:20px 22px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);transition:transform .18s ease,border-color .18s ease}
.card:hover{transform:translateY(-2px);border-color:var(--brand)}
.cover{width:128px;height:88px;object-fit:cover;border-radius:calc(var(--radius) / 2);flex-shrink:0}
.card-body{min-width:0}
.card h2{margin:0 0 6px;font-size:19px;line-height:1.4}
.card h2 a:hover{color:var(--brand)}
.meta{display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px;color:var(--secondary)}
.chip{border:1px solid var(--border);border-radius:9999px;padding:2px 10px}
.summary{margin:10px 0 0;color:var(--secondary);line-height:1.75;font-size:14px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.footer{margin-top:36px;text-align:center;font-size:13px;color:var(--secondary)}
.footer a{color:var(--brand)}
@media(max-width:640px){.wrap{padding:24px 14px 48px}.hero{padding:26px 22px 22px}h1{font-size:26px}.card{flex-direction:column}.cover{width:100%;height:160px}}
`

export const rssPageCss = `${themeVars}\n${css}`

export const rssPageScript = `
(function(){
  var saved=null;
  try{saved=localStorage.getItem('rss-theme')}catch(e){}
  if(saved){document.documentElement.setAttribute('data-theme',saved)}
  function mark(){
    var cur=document.documentElement.getAttribute('data-theme');
    var btns=document.querySelectorAll('[data-set-theme]');
    for(var i=0;i!==btns.length;i++){
      if(btns[i].getAttribute('data-set-theme')===cur){btns[i].classList.add('active')}else{btns[i].classList.remove('active')}
    }
  }
  mark();
  document.addEventListener('click',function(ev){
    var t=ev.target.closest('[data-set-theme]');
    if(t){
      var id=t.getAttribute('data-set-theme');
      document.documentElement.setAttribute('data-theme',id);
      try{localStorage.setItem('rss-theme',id)}catch(e){}
      mark();
      return;
    }
    if(ev.target.id==='copy-feed'){
      var url=location.origin+location.pathname;
      if(navigator.clipboard){navigator.clipboard.writeText(url)}
      ev.target.textContent='已复制';
      setTimeout(function(){ev.target.textContent='复制订阅地址'},1600);
    }
  });
  var times=document.querySelectorAll('time[data-date]');
  for(var j=0;j!==times.length;j++){
    var d=new Date(times[j].getAttribute('data-date'));
    if(!isNaN(d)){times[j].textContent=d.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})}
  }
})();
`

/** 默认主题跟随站点配置 */
export const rssActiveThemeId = (): ThemeId =>
	getThemePreset((siteContent as { themeId?: string }).themeId ?? DEFAULT_THEME_ID).id

export const escapeHtml = (value: string): string =>
	value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export interface RssPageItem {
	title: string
	link: string
	date: string
	tags: string[]
	summary?: string
	cover?: string
}

const formatDate = (date: string): string => {
	const d = new Date(date)
	if (Number.isNaN(d.getTime())) return date
	return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' })
}

const renderCard = (item: RssPageItem): string => `
		<article class="card">
			${item.cover ? `<img class="cover" loading="lazy" alt="" src="${escapeHtml(item.cover)}"/>` : ''}
			<div class="card-body">
				<h2><a href="${escapeHtml(item.link)}">${escapeHtml(item.title)}</a></h2>
				<div class="meta">
					<time data-date="${escapeHtml(item.date)}">${escapeHtml(formatDate(item.date))}</time>
					${item.tags.map(tag => `<span class="chip">${escapeHtml(tag)}</span>`).join('')}
				</div>
				${item.summary ? `<p class="summary">${escapeHtml(item.summary)}</p>` : ''}
			</div>
		</article>`

/** 浏览器直开 /rss.xml 时返回的美化页（内容协商的 HTML 一侧） */
export function buildRssHtmlPage(options: {
	siteTitle: string
	description: string
	feedUrl: string
	siteUrl: string
	items: RssPageItem[]
}): string {
	const { siteTitle, description, feedUrl, siteUrl, items } = options
	return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${rssActiveThemeId()}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(siteTitle)} · RSS 订阅</title>
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(siteTitle)}" href="${escapeHtml(feedUrl)}"/>
<style>${rssPageCss}</style>
</head>
<body>
<div class="wrap">
	<header class="hero">
		<span class="badge">RSS FEED</span>
		<h1>${escapeHtml(siteTitle)}</h1>
		<p class="desc">${escapeHtml(description)}</p>
		<div class="feed-url">
			<code>${escapeHtml(feedUrl)}</code>
			<button type="button" class="btn" id="copy-feed">复制订阅地址</button>
		</div>
		<p class="hint">这是 RSS 订阅源，把上面的地址粘贴到你的阅读器（Feedly、Inoreader、Reeder、NetNewsWire 等）即可订阅更新。下面是最新文章预览。</p>
		<nav class="themes">${rssThemeButtons}</nav>
	</header>
	<main class="list">${items.map(renderCard).join('')}
	</main>
	<footer class="footer">
		<a href="${escapeHtml(siteUrl)}">← 回到博客首页</a>
	</footer>
</div>
<script>${rssPageScript}</script>
</body>
</html>`
}
