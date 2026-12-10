import { useEffect, useRef, useState } from 'react';
import FixedPreview from './FixedPreview';
import { FONT_OPTIONS } from './config/fontOptions';
import type { TextStyle } from './utils/canvas';
import './schedule-editor.css';

type DayEntry = { date: string; main: string; note: string; dateColor: string; mainColor: string; noteColor: string };
const colors = [
  { label: '黒', value: '#222222' }, { label: '赤', value: '#d71920' }, { label: '青', value: '#1769aa' },
  { label: '緑', value: '#25804a' }, { label: 'オレンジ', value: '#e67817' },
];
const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
const freshDays = (): DayEntry[] => Array.from({ length: 14 }, (_, i) => ({ date: '', main: '', note: '', dateColor: i % 7 === 0 ? colors[1].value : colors[0].value, mainColor: colors[0].value, noteColor: colors[0].value }));
const makeStyle = (size: number, color = '#222222'): TextStyle => ({ size, family: FONT_OPTIONS[0].value, weight: 700, color, offsetX: 0, offsetY: 0 });
const initialTitleStyle = (): TextStyle => makeStyle(82);
const initialDateStyle = (): TextStyle => makeStyle(42);
const templateUrl = `${import.meta.env.BASE_URL}templates/schedule/schedule-template.png`;
const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; });

function wrap(ctx: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const result: string[] = [];
  for (const paragraph of value.split('\n')) {
    let line = '';
    for (const character of paragraph) {
      if (line && ctx.measureText(line + character).width > maxWidth) { result.push(line); line = character; }
      else line += character;
    }
    result.push(line);
  }
  return result;
}

export default function ScheduleEditor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [title, setTitle] = useState('');
  const [titleStyle, setTitleStyle] = useState(initialTitleStyle);
  const [dateStyle, setDateStyle] = useState(initialDateStyle);
  const [days, setDays] = useState<DayEntry[]>(freshDays);
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);
  const [dateSettingsOpen, setDateSettingsOpen] = useState(false);
  const [weeksOpen, setWeeksOpen] = useState([true, true]);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [created, setCreated] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void loadImage(templateUrl).then((background) => {
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = 2000;
      canvas.height = 1414;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(background, 0, 0, 2000, 1414);
      ctx.textBaseline = 'top';
      if (title) {
        ctx.font = `${titleStyle.weight} ${titleStyle.size}px ${titleStyle.family}`;
        ctx.fillStyle = titleStyle.color;
        ctx.textAlign = 'center';
        wrap(ctx, title, 1700).forEach((line, i) => ctx.fillText(line, 1000 + titleStyle.offsetX, 105 + titleStyle.offsetY + i * titleStyle.size * 1.2));
      }
      const centersX = [207, 472, 737, 1002, 1267, 1532, 1797];
      days.forEach((day, index) => {
        const col = index % 7;
        const row = Math.floor(index / 7);
        const centerX = centersX[col];
        const top = row === 0 ? 588 : 926;
        const dateY = top + 50;
        const mainY = top + 142;
        const noteY = top + 238;
      const drawCentered = (value: string, color: string, size: number, y: number, weight = 700, family = FONT_OPTIONS[0].value, offsetX = 0) => {
          if (!value) return;
          ctx.font = `${weight} ${size}px ${family}`;
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          wrap(ctx, value, 225).forEach((line, lineIndex) => ctx.fillText(line, centerX + offsetX, y + lineIndex * size * 1.28, 225));
        };
        drawCentered(day.date, day.dateColor, dateStyle.size, dateY + dateStyle.offsetY, dateStyle.weight, dateStyle.family, dateStyle.offsetX);
        drawCentered(day.main, day.mainColor, /^[○×〇✕]$/.test(day.main.trim()) ? 94 : 55, mainY);
        drawCentered(day.note, day.noteColor, 32, noteY);
      });
    }).catch(() => { if (!cancelled) setError('予定表の背景テンプレートを読み込めませんでした'); });
    return () => { cancelled = true; };
  }, [title, titleStyle, dateStyle, days]);

  const updateDay = (index: number, patch: Partial<DayEntry>) => setDays((current) => current.map((day, i) => i === index ? { ...day, ...patch } : day));
  const copyPrevious = (index: number) => {
    if (!index) return;
    const previous = days[index - 1];
    updateDay(index, { main: previous.main, note: previous.note, mainColor: previous.mainColor, noteColor: previous.noteColor });
  };
  const resetAll = () => {
    setTitle(''); setTitleStyle(initialTitleStyle()); setDateStyle(initialDateStyle()); setDays(freshDays());
    setTitleSettingsOpen(false); setDateSettingsOpen(false); setCreated(false); setError('');
  };
  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = '予定表.png';
    anchor.click();
  };
  const textStyleControls = (style: TextStyle, update: (next: TextStyle) => void, reset: () => void, includeColor = true) => <div className="schedule-style-controls">
    <label>文字サイズ <output>{style.size}px</output><input type="range" min="20" max="160" value={style.size} onChange={(e) => update({ ...style, size: +e.target.value })} /></label>
    <label>フォント<select value={style.family} onChange={(e) => update({ ...style, family: e.target.value })}>{FONT_OPTIONS.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}</select></label>
    <label>太さ<select value={style.weight} onChange={(e) => update({ ...style, weight: +e.target.value as TextStyle['weight'] })}>{[400, 500, 600, 700, 800, 900].map((weight) => <option key={weight} value={weight}>{weight}</option>)}</select></label>
    {includeColor && <label>文字色<input className="color" type="color" value={style.color} onChange={(e) => update({ ...style, color: e.target.value })} /></label>}
    {(['offsetX', 'offsetY'] as const).map((axis) => <label key={axis}>{axis === 'offsetX' ? '左右' : '上下'} <output>{style[axis]}px</output><input type="range" min="-300" max="300" value={style[axis]} onChange={(e) => update({ ...style, [axis]: +e.target.value })} /></label>)}
    <button type="button" onClick={reset}>初期設定に戻す</button>
  </div>;

  return <div className="schedule-editor">
    <section className="card"><h2>タイトル</h2><label>予定表タイトル<textarea rows={2} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：年末年始の診療時間" /></label>
      <button type="button" className="details" onClick={() => setTitleSettingsOpen((value) => !value)} aria-expanded={titleSettingsOpen}>タイトルの文字設定 <b>{titleSettingsOpen ? '−' : '+'}</b></button>
      {titleSettingsOpen && textStyleControls(titleStyle, setTitleStyle, () => setTitleStyle(initialTitleStyle()))}
      <button type="button" className="details" onClick={() => setDateSettingsOpen((value) => !value)} aria-expanded={dateSettingsOpen}>全日付共通設定 <b>{dateSettingsOpen ? '−' : '+'}</b></button>
      {dateSettingsOpen && <><p className="schedule-hint">日付の色は各日ごとに変更できます。</p>{textStyleControls(dateStyle, setDateStyle, () => setDateStyle(initialDateStyle()), false)}</>}
    </section>
    {[0, 1].map((row) => <section className="card" key={row}>
      <button type="button" className="details" aria-expanded={weeksOpen[row]} onClick={() => setWeeksOpen((current) => current.map((value, i) => i === row ? !value : value))}>{row === 0 ? '上段 1週間' : '下段 1週間'}<b>{weeksOpen[row] ? '−' : '+'}</b></button>
      {weeksOpen[row] && <div className="schedule-days">{days.slice(row * 7, row * 7 + 7).map((day, col) => {
        const index = row * 7 + col;
        return <article className="schedule-day" key={index}>
          <div className="schedule-day-heading"><strong>{row === 0 ? '上段' : '下段'}・{weekdays[col]}</strong>{index > 0 && <button type="button" onClick={() => copyPrevious(index)}>前の日をコピー</button>}</div>
          <label>日付<input value={day.date} onChange={(e) => updateDay(index, { date: e.target.value })} placeholder="例：28日" /></label>
          <label>メイン表示<textarea rows={2} value={day.main} onChange={(e) => updateDay(index, { main: e.target.value })} placeholder="例：8時〜15時、○、×" /></label>
          <label>補足文<textarea rows={2} value={day.note} onChange={(e) => updateDay(index, { note: e.target.value })} placeholder="複数行入力できます" /></label>
          <label>日付の文字色<select value={day.dateColor} onChange={(e) => updateDay(index, { dateColor: e.target.value })}>{colors.map((color) => <option key={color.value} value={color.value}>{color.label}</option>)}</select></label>
          <label>メインの文字色<select value={day.mainColor} onChange={(e) => updateDay(index, { mainColor: e.target.value })}>{colors.map((color) => <option key={color.value} value={color.value}>{color.label}</option>)}</select></label>
          <label>補足文の文字色<select value={day.noteColor} onChange={(e) => updateDay(index, { noteColor: e.target.value })}>{colors.map((color) => <option key={color.value} value={color.value}>{color.label}</option>)}</select></label>
        </article>;
      })}</div>}
    </section>)}
    <FixedPreview label="予定表プレビュー" expanded={previewOpen} onToggle={() => setPreviewOpen((value) => !value)}><canvas ref={canvasRef} aria-label="2000×1414px予定表プレビュー" /></FixedPreview>
    {error && <p className="error" role="alert">{error}</p>}
    <button type="button" className="create" onClick={() => { setError(''); setCreated(true); }}>予定表を作成</button>
    <button type="button" className="clear-inputs" onClick={resetAll}>入力内容をすべてクリア</button>
    {created && <section className="exports"><h2>予定表を作成しました</h2><button type="button" className="photo-save" onClick={download}>画像を保存（PNG）</button><button type="button" className="photo-save" onClick={download}>ファイルに保存</button></section>}
  </div>;
}
