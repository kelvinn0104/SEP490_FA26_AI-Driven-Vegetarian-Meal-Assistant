import { useId, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { aiOutcomes, dailyStats } from '../../utils/adminMetrics';

const number = n => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
const day = date => date.slice(5, 10).split('-').reverse().join('/');
const metrics = [
  ['activeUsers', 'Người hoạt động', 'Có phiên đăng nhập, làm mới phiên hoặc gọi AI trong ngày.'],
  ['newUsers', 'Đăng ký mới', 'Tài khoản tạo mới, gồm mọi vai trò.'],
  ['queries', 'Lượt gọi AI', 'Gồm cả lượt gọi thành công và thất bại.'],
];

export function ActivityTrend({ rows, days, onDays, error, retry }) {
  const [key, setKey] = useState('activeUsers');
  const available = metrics.filter(([field]) => rows?.some(row => row[field] != null));
  const field = available.some(([id]) => key === id) ? key : available[0]?.[0] || key;
  const stats = dailyStats(rows, field, days);
  return (
    <section className="va-surface ops-trend">
      <header><h2>Hoạt động theo ngày</h2>
        <div className="ops-period" role="group" aria-label="Khoảng thời gian">
          {[7,14,30].map(n => <button key={n} aria-pressed={days === n} onClick={() => onDays(n)}>{n} ngày</button>)}
        </div>
      </header>
      <div className="ops-series" role="group" aria-label="Chỉ số biểu đồ">
        {metrics.map(([id,label]) => <button key={id} disabled={!available.some(([v]) => v === id)}
          aria-pressed={field === id} onClick={() => setKey(id)}>{label}</button>)}
      </div>
      {error || (rows && !stats) ? <p role="alert">{error || 'Thiếu số liệu trong khoảng ngày đã chọn.'} <button className="va-button" onClick={retry}>Tải lại</button></p>
        : !stats ? <p role="status">Đang tải biểu đồ…</p>
        : <DailyPlot key={field + days} stats={stats} field={field} />}
    </section>
  );
}

function DailyPlot({ stats, field }) {
  const { ordered, values, peak, average, total, max } = stats;
  const [hover, setHover] = useState(null);
  const gradient = useId();
  const last = values.length - 1;
  const active = hover ?? last;
  const x = i => i / last * 600;
  const y = v => 170 - v / max * 170;
  const path = values.map((v,i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ');
  const [, label, hint] = metrics.find(([id]) => id === field);
  function select(e) {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(last, Math.round((e.clientX - box.left) * last / box.width))));
  }
  return (
    <>
      <div className="ops-figures">
        <div><strong>{number(field === 'activeUsers' ? average : total)}</strong> {field === 'activeUsers' ? 'người/ngày' : 'trong kỳ'}</div>
        <span aria-live="polite">{day(ordered[active].date)} · <b>{number(values[active])}</b></span>
      </div>
      {peak === 0 ? <div className="ops-zero">Không phát sinh {label.toLowerCase()} trong {values.length} ngày này.</div> :
        <div className="ops-plot" role="slider" tabIndex={0} aria-label={label + ' theo ngày'}
          aria-valuemin={1} aria-valuemax={values.length} aria-valuenow={active + 1}
          aria-valuetext={day(ordered[active].date) + ', ' + values[active]}
          onPointerDown={select} onPointerMove={select}
          onPointerLeave={e => { if (e.pointerType === 'mouse') setHover(null); }}
          onKeyDown={e => {
            const next = {ArrowLeft:active-1, ArrowDown:active-1, ArrowRight:active+1, ArrowUp:active+1, Home:0, End:last}[e.key];
            if (typeof next === 'number') { e.preventDefault(); setHover(Math.max(0, Math.min(last, next))); }
          }}>
          {[0,1,2,3,4].map(i => <div key={i} className="ops-gridline" style={{top:i*25+'%'}}><span>{number(max*(4-i)/4)}</span></div>)}
          <svg viewBox="0 0 600 170" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" /><stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient></defs>
            <path d={path + ' L600 170 L0 170 Z'} fill={'url(#' + gradient + ')'} />
            <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <i style={{left:100*active/last+'%'}}><b style={{top:y(values[active])/1.7+'%'}} /></i>
          {ordered.map((r,i) => (i === last || (i % Math.ceil(last/4) === 0 && i < last - 1)) &&
            <time dateTime={r.date} key={r.date} style={{left:100*i/last+'%'}}>{day(r.date)}</time>)}
        </div>}
      <p>{peak > 0 && <b>Cao nhất {number(peak)} · {day(ordered[values.indexOf(peak)].date)}. </b>}{hint} Giờ Việt Nam.</p>
    </>
  );
}

export function AiReliability({ stats, onNavigate }) {
  const data = aiOutcomes(stats?.totalAiQueries, stats?.systemErrorsCount);
  return <section className="va-surface ops-reliability">
    <header><h2>Kết quả gọi AI</h2><button className="va-button" onClick={() => onNavigate('ai-model-monitoring')}>Giám sát <ArrowUpRight size={14}/></button></header>
    {!data?.total ? <p>{data ? 'Chưa có lượt gọi AI.' : 'Chưa có số liệu.'}</p> :
      <>
        <div className="ops-ring" style={{'--ratio': data.rate * 360 + 'deg'}}>
          <div><strong>{number(data.rate * 100)}%</strong>Thành công</div>
        </div>
        <dl>{[['Thành công',data.passed],['Thất bại',data.failed],['Tổng lượt đã ghi',data.total]].map(([name,value]) =>
          <div key={name}><dt>{name}</dt><dd>{number(value)}</dd></div>)}</dl>
      </>}
  </section>;
}

export function FeatureUsage({ summary }) {
  const [sort, setSort] = useState('totalCalls');
  const modules = [...summary.modules].sort((a,b) => b[sort] - a[sort]);
  const max = Math.max(1, ...modules.map(m => m[sort]));
  const duration = sort === 'avgLatencyMs';
  return <section className="va-surface ops-features">
    <header><h2>Hiệu suất theo tính năng</h2>
      <div className="ops-period" role="group" aria-label="So sánh theo">
        {Object.entries({totalCalls:'Lượt gọi',failedCalls:'Lỗi',avgLatencyMs:'Độ trễ'}).map(([key,label]) =>
          <button key={key} aria-pressed={key===sort} onClick={() => setSort(key)}>{label}</button>)}
      </div>
    </header>
    {modules.map(m => <div className="ops-bar" key={m.feature}>
      <span>{m.label}</span><div><i style={{width:100*m[sort]/max+'%', background:sort==='failedCalls'?'var(--va-danger)':'var(--va-green)'}} /></div>
      <b>{Number.isFinite(m[sort]) && (!duration || m[sort] > 0) ? number(m[sort]) + (duration?' ms':'') : '—'}</b>
    </div>)}
    <p>Tối đa 1.000 lượt gần nhất. Độ trễ tính trung bình. Kiểm duyệt có thể gồm nhật ký xử lý bài.</p>
  </section>;
}
