import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  API, activateModel, archiveFact, createFact, createUser, detectCampaigns, downloadReport, fetchAudit, fetchCampaigns, fetchFacts,
  fetchModels, fetchSettings, fetchSources, fetchUsers, patchUser, saveSettings, setTrust, updateFact,
  type AdminUser, type AuditRow, type CampaignRow, type FactStatus, type KFact, type ModelRow, type Role, type Settings, type SourceRow,
} from './api';

const fmtDate = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString('ru-RU'); };
const ROLES: [Role, string][] = [['user', 'Пользователь'], ['analyst', 'Аналитик'], ['expert', 'Эксперт'], ['admin', 'Администратор']];
const FACT_ST: [FactStatus, string][] = [['confirmed', 'Подтверждён'], ['fake', 'Известный фейк'], ['archived', 'В архиве']];

// загрузка списка с обработкой ошибки
function useList<T>(load: () => Promise<T[]>, deps: unknown[] = []) {
  const [data, setData] = useState<T[]>([]); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => { try { setData(await load()); setError(''); } catch (e) { setError((e as Error).message); } setLoading(false); }, deps);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload, setError };
}

function Head({ eyebrow, title, hint }: { eyebrow: string; title: string; hint: string }) {
  return <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="small">{hint}</p></div>;
}
const NoServer = ({ title }: { title: string }) => <>
  <Head eyebrow="Рабочее пространство" title={title} hint="Раздел работает с серверным приложением." />
  <div className="card"><p className="small">Демо-режим без сервера: задайте адрес сервера в переменной VITE_API_URL, чтобы открыть этот раздел.</p></div></>;
const Err = ({ text }: { text: string }) => (text ? <div className="err" role="alert">{text}</div> : null);
const Ok = ({ text }: { text: string }) => (text ? <div className="okbox" role="status">{text}</div> : null);

// ---------- UC-10: база фактов ----------
export function Facts() {
  const [st, setSt] = useState(''); const [q, setQ] = useState(''); const [qq, setQq] = useState('');
  const { data, error, loading, reload, setError } = useList<KFact>(() => fetchFacts(st || undefined, qq || undefined), [st, qq]);
  const [edit, setEdit] = useState<KFact | null>(null); const [text, setText] = useState(''); const [url, setUrl] = useState(''); const [fst, setFst] = useState<FactStatus>('confirmed');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  if (!API) return <NoServer title="База фактов" />;
  const reset = () => { setEdit(null); setText(''); setUrl(''); setFst('confirmed'); };
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(''); setError('');
    try { await f(); setMsg(ok); reset(); await reload(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const valid = text.trim().length >= 10;
  const save = () => run(() => (edit ? updateFact(edit.id, { statement: text.trim(), source_url: url, status: fst }) : createFact(text.trim(), url, fst)),
    edit ? 'Факт обновлён, вектор пересчитан.' : 'Факт добавлен в базу.');
  return <>
    <Head eyebrow="Рабочее пространство" title="База фактов" hint="Подтверждённые утверждения и известные фейки. По ним система ищет совпадения при проверке записей." />
    <div className="card"><h3>{edit ? `Факт № ${edit.id}` : 'Новый факт'}</h3>
      <label htmlFor="ft">Утверждение</label>
      <textarea id="ft" rows={3} value={text} aria-invalid={text.length > 0 && !valid} onChange={e => setText(e.target.value)} placeholder="Например: Стоимость проезда с 1 января повышается на 8 %, а не вдвое." />
      <div className="small">Не менее 10 символов.</div>
      <div className="grid2"><div><label htmlFor="fu">Ссылка на первоисточник</label><input id="fu" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" /></div>
        <div><label htmlFor="fs">Статус</label><select id="fs" value={fst} onChange={e => setFst(e.target.value as FactStatus)}>{FACT_ST.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div></div>
      <p style={{ display: 'flex', gap: 8 }}><button className="btn" disabled={!valid || busy} onClick={() => void save()}>{edit ? 'Сохранить' : 'Добавить факт'}</button>
        {edit && <button className="btn sec" onClick={reset}>Отмена</button>}</p></div>
    <Ok text={msg} /><Err text={error} />
    <div className="card grid2">
      <div><label htmlFor="fst" style={{ marginTop: 0 }}>Статус</label><select id="fst" value={st} onChange={e => setSt(e.target.value)}><option value="">Все</option>{FACT_ST.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><label htmlFor="fq" style={{ marginTop: 0 }}>Поиск по тексту</label>
        <input id="fq" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && setQq(q)} onBlur={() => setQq(q)} placeholder="Введите слово и нажмите Enter" /></div></div>
    <div className="card">{loading ? <p className="small">Загрузка…</p> : data.length === 0 ? <p className="small">Фактов не найдено.</p> :
      <table><thead><tr><th>Утверждение</th><th>Статус</th><th>Добавлен</th><th /></tr></thead><tbody>
        {data.map(f => <tr key={f.id}><td><b>{f.statement}</b>{f.sourceUrl && <div className="small">{f.sourceUrl}</div>}</td>
          <td>{FACT_ST.find(x => x[0] === f.status)?.[1] ?? f.status}</td><td className="small">{fmtDate(f.createdAt)}</td>
          <td style={{ whiteSpace: 'nowrap' }}><button className="btn sec" disabled={busy} onClick={() => { setEdit(f); setText(f.statement); setUrl(f.sourceUrl); setFst(f.status); setMsg(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Изменить</button>{' '}
            {f.status !== 'archived' && <button className="btn sec" disabled={busy} onClick={() => void run(() => archiveFact(f.id), 'Факт перенесён в архив.')}>В архив</button>}</td></tr>)}
      </tbody></table>}</div></>;
}

// ---------- UC-11: реестр источников ----------
export function Sources({ role }: { role: Role }) {
  const [q, setQ] = useState(''); const [qq, setQq] = useState('');
  const { data, error, loading, reload, setError } = useList<SourceRow>(() => fetchSources(qq || undefined), [qq]);
  const [vals, setVals] = useState<Record<number, string>>({}); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  if (!API) return <NoServer title="Реестр источников" />;
  const can = role === 'admin';
  const save = async (s: SourceRow) => {
    const v = Number((vals[s.id] ?? '').replace(',', '.'));
    if (!isFinite(v) || v < 0 || v > 1) { setError('Уровень доверия должен быть числом от 0 до 1.'); return; }
    setBusy(true); setMsg(''); setError('');
    try { await setTrust(s.id, v); setMsg(`Доверие к «${s.domain}» изменено: ${v.toFixed(2)}.`); setVals(x => { const { [s.id]: _, ...rest } = x; return rest; }); await reload(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return <>
    <Head eyebrow="Рабочее пространство" title="Реестр источников" hint={can ? 'Уровень доверия влияет на итоговый риск проверки. Изменение записывается в журнал.' : 'Список источников и их показатели. Изменять доверие может администратор.'} />
    <div className="card"><label htmlFor="sq" style={{ marginTop: 0 }}>Поиск по домену</label>
      <input id="sq" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && setQq(q)} onBlur={() => setQq(q)} placeholder="Например: city.example" /></div>
    <Ok text={msg} /><Err text={error} />
    <div className="card">{loading ? <p className="small">Загрузка…</p> : data.length === 0 ? <p className="small">Источников пока нет: они появляются при проверке ссылок.</p> :
      <table><thead><tr><th>Источник</th><th>Проверок</th><th>Недостоверных</th><th>Средний риск</th><th>Доверие</th></tr></thead><tbody>
        {data.map(s => <tr key={s.id}><td><b>{s.domain}</b><div className="small">{s.platform}</div></td><td>{s.checks}</td><td>{s.fakes}</td><td>{s.avgRisk.toFixed(2)}</td>
          <td>{can ? <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input aria-label={`Доверие к ${s.domain}`} style={{ width: '5rem' }} value={vals[s.id] ?? s.trust.toFixed(2)} onChange={e => setVals(x => ({ ...x, [s.id]: e.target.value }))} />
            <button className="btn sec" disabled={busy || vals[s.id] === undefined} onClick={() => void save(s)}>Сохранить</button></span> : s.trust.toFixed(2)}</td></tr>)}
      </tbody></table>}</div></>;
}

// ---------- UC-12: пользователи и роли ----------
export function Users({ me }: { me: number }) {
  const { data, error, loading, reload, setError } = useList<AdminUser>(fetchUsers);
  const [login, setLogin] = useState(''); const [name, setName] = useState(''); const [pw, setPw] = useState(''); const [role, setRole] = useState<Role>('user');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  if (!API) return <NoServer title="Пользователи и роли" />;
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(''); setError('');
    try { await f(); setMsg(ok); await reload(); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const loginOk = /^[A-Za-z0-9_.-]{3,64}$/.test(login); const valid = loginOk && name.trim().length >= 2 && pw.length >= 8;
  return <>
    <Head eyebrow="Администрирование" title="Пользователи и роли" hint="Создание учётных записей, назначение ролей и блокировка. Действия записываются в журнал." />
    <div className="card"><h3>Новый пользователь</h3>
      <div className="grid2"><div><label htmlFor="ul">Логин</label><input id="ul" value={login} aria-invalid={login.length > 0 && !loginOk} onChange={e => setLogin(e.target.value)} />
        <div className="small">Латиница, цифры, точка, дефис, подчёркивание; от 3 символов.</div></div>
        <div><label htmlFor="un">ФИО</label><input id="un" value={name} onChange={e => setName(e.target.value)} /></div>
        <div><label htmlFor="up">Пароль</label><input id="up" type="password" autoComplete="new-password" value={pw} aria-invalid={pw.length > 0 && pw.length < 8} onChange={e => setPw(e.target.value)} />
          <div className="small">Не менее 8 символов.</div></div>
        <div><label htmlFor="ur">Роль</label><select id="ur" value={role} onChange={e => setRole(e.target.value as Role)}>{ROLES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div></div>
      <p><button className="btn" disabled={!valid || busy} onClick={() => void run(() => createUser(login, pw, name.trim(), role), `Пользователь «${login}» создан.`).then(ok => { if (ok) { setLogin(''); setName(''); setPw(''); setRole('user'); } })}>Создать</button></p></div>
    <Ok text={msg} /><Err text={error} />
    <div className="card">{loading ? <p className="small">Загрузка…</p> :
      <table><thead><tr><th>Пользователь</th><th>Роль</th><th>Статус</th><th /></tr></thead><tbody>
        {data.map(u => <tr key={u.id}><td><b>{u.login}</b><div className="small">{u.fullName}</div></td>
          <td><select aria-label={`Роль ${u.login}`} value={u.role} disabled={busy || u.id === me} onChange={e => void run(() => patchUser(u.id, { role: e.target.value as Role }), `Роль «${u.login}» изменена.`)}>
            {ROLES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
          <td>{u.status === 'active' ? 'Активен' : 'Заблокирован'}</td>
          <td style={{ whiteSpace: 'nowrap' }}>
            <button className="btn sec" disabled={busy || u.id === me} onClick={() => void run(() => patchUser(u.id, { status: u.status === 'active' ? 'blocked' : 'active' }), u.status === 'active' ? `«${u.login}» заблокирован.` : `«${u.login}» разблокирован.`)}>{u.status === 'active' ? 'Заблокировать' : 'Разблокировать'}</button>{' '}
            <button className="btn sec" disabled={busy} onClick={() => { const p = window.prompt(`Новый пароль для «${u.login}» (не менее 8 символов):`); if (p) void run(() => patchUser(u.id, { password: p }), `Пароль «${u.login}» изменён.`); }}>Сбросить пароль</button></td></tr>)}
      </tbody></table>}</div></>;
}

// ---------- UC-13: пороги, коэффициенты, версии модели ----------
const W_NAMES: Record<string, string> = { a1: 'a1 · недостоверность / накрутка', a2: 'a2 · манипуляция', a3: 'a3 · кликбейт', a4: 'a4 · сходство с известным фейком', a5: 'a5 · недоверие к источнику' };
export function Models() {
  const [s, setS] = useState<Settings | null>(null); const [error, setErrorS] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const models = useList<ModelRow>(fetchModels);
  useEffect(() => { if (API) fetchSettings().then(setS).catch(e => setErrorS((e as Error).message)); }, []);
  if (!API) return <NoServer title="Пороги и версии модели" />;
  const sum = s ? Object.values(s.weights).reduce((a, b) => a + b, 0) : 0;
  const problems = !s ? [] : [
    ...(s.tau1 >= s.tau2 ? ['Порог τ1 должен быть меньше τ2.'] : []),
    ...(Math.abs(sum - 1) > 0.001 ? [`Сумма коэффициентов равна ${sum.toFixed(2)}, должна быть 1.`] : []),
  ];
  const num = (v: string) => { const x = Number(v.replace(',', '.')); return isFinite(x) ? x : 0; };
  const save = async () => {
    if (!s) return; setBusy(true); setMsg(''); setErrorS('');
    try { await saveSettings(s); setMsg('Настройки сохранены и применяются к новым проверкам.'); } catch (e) { setErrorS((e as Error).message); }
    setBusy(false);
  };
  const act = async (id: number) => {
    setBusy(true); setMsg(''); models.setError('');
    try { await activateModel(id); setMsg('Версия модели активирована.'); await models.reload(); } catch (e) { models.setError((e as Error).message); }
    setBusy(false);
  };
  const f = (x: number | null) => (x == null ? '—' : x.toFixed(3));
  return <>
    <Head eyebrow="Администрирование" title="Пороги и версии модели" hint="Пороги вердикта, коэффициенты формулы риска и активная версия классификатора." />
    <Ok text={msg} /><Err text={error} /><Err text={models.error} />
    {s && <div className="card"><h3>Пороги и коэффициенты</h3>
      <div className="grid2">
        <div><label htmlFor="t1">Порог τ1 (подозрительно)</label><input id="t1" value={s.tau1} onChange={e => setS({ ...s, tau1: num(e.target.value) })} /></div>
        <div><label htmlFor="t2">Порог τ2 (недостоверно)</label><input id="t2" value={s.tau2} onChange={e => setS({ ...s, tau2: num(e.target.value) })} /></div>
        <div><label htmlFor="ft2">Порог сходства с фактом</label><input id="ft2" value={s.fact_threshold} onChange={e => setS({ ...s, fact_threshold: num(e.target.value) })} /></div>
        <div><label htmlFor="to">Время ожидания ML-сервиса, с</label><input id="to" value={s.ml_timeout_s} onChange={e => setS({ ...s, ml_timeout_s: num(e.target.value) })} /></div></div>
      <h4 style={{ marginTop: 16 }}>Коэффициенты формулы риска</h4>
      <div className="grid2">{Object.keys(W_NAMES).map(k => <div key={k}><label htmlFor={k}>{W_NAMES[k]}</label>
        <input id={k} value={s.weights[k] ?? 0} onChange={e => setS({ ...s, weights: { ...s.weights, [k]: num(e.target.value) } })} /></div>)}</div>
      <p className="small">Сумма коэффициентов: <b>{sum.toFixed(2)}</b></p>
      {problems.map(p => <div className="err" key={p}>{p}</div>)}
      <p><button className="btn" disabled={busy || problems.length > 0} onClick={() => void save()}>Сохранить</button></p></div>}
    <div className="card"><h3>Версии модели</h3>{models.loading ? <p className="small">Загрузка…</p> : models.data.length === 0 ? <p className="small">Версий пока нет.</p> :
      <table><thead><tr><th>Версия</th><th>Статус</th><th>F1 (macro)</th><th>FPR</th><th>Обучена</th><th /></tr></thead><tbody>
        {models.data.map(m => <tr key={m.id}><td><b>{m.name}</b> {m.version}</td><td>{m.status === 'active' ? '● Активна' : m.status === 'archived' ? 'В архиве' : m.status}</td><td>{f(m.f1Macro)}</td><td>{f(m.fpr)}</td>
          <td className="small">{fmtDate(m.trainedAt)}</td><td>{m.status !== 'active' && <button className="btn sec" disabled={busy} onClick={() => void act(m.id)}>Активировать</button>}</td></tr>)}
      </tbody></table>}
      <p className="small">Дообучение выполняется отдельным процессом (скрипт ml/train/train.py); готовая версия регистрируется в этом списке.</p></div></>;
}

// ---------- UC-14: журнал аудита ----------
const ACTIONS: Record<string, string> = { login: 'Вход', check: 'Проверка записи', feedback: 'Отклик на результат', task_take: 'Задача взята в работу', task_resolve: 'Решение эксперта', fact_create: 'Добавление факта', fact_update: 'Изменение факта', fact_archive: 'Архивация факта', source_trust_set: 'Изменение доверия к источнику', user_create: 'Создание пользователя', user_update: 'Изменение пользователя', settings_update: 'Изменение настроек', model_activate: 'Активация модели', campaigns_detect: 'Поиск кампаний', report_export: 'Выгрузка отчёта' };
export function Audit() {
  const [act, setAct] = useState('');
  const { data, error, loading } = useList<AuditRow>(() => fetchAudit(act || undefined), [act]);
  if (!API) return <NoServer title="Журнал аудита" />;
  return <>
    <Head eyebrow="Администрирование" title="Журнал аудита" hint="Действия пользователей и системные события, от новых к старым." />
    <div className="card"><label htmlFor="aa" style={{ marginTop: 0 }}>Тип события</label>
      <select id="aa" value={act} onChange={e => setAct(e.target.value)} style={{ maxWidth: '22rem' }}><option value="">Все события</option>{Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <Err text={error} />
    <div className="card">{loading ? <p className="small">Загрузка…</p> : data.length === 0 ? <p className="small">Записей нет.</p> :
      <table><thead><tr><th>Время</th><th>Пользователь</th><th>Событие</th><th>Подробности</th></tr></thead><tbody>
        {data.map(a => <tr key={a.id}><td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.createdAt)}</td><td>{a.user}</td><td>{ACTIONS[a.action] ?? a.action}</td>
          <td className="small" style={{ wordBreak: 'break-word' }}>{a.details ? JSON.stringify(a.details) : '—'}</td></tr>)}
      </tbody></table>}</div></>;
}

// ---------- UC-7 и UC-8: кампании и выгрузка отчётов (используются на экране аналитики) ----------
export function Campaigns({ days }: { days: number }): ReactNode {
  const { data, error, loading, reload, setError } = useList<CampaignRow>(fetchCampaigns);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const find = async () => {
    setBusy(true); setMsg(''); setError('');
    try { const r = await detectCampaigns(Math.max(1, days), 0.85); setMsg(r.campaigns.length ? `Найдено кампаний: ${r.campaigns.length}.` : 'Новых кампаний не найдено.'); await reload(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return <div className="card"><div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><h3 style={{ marginRight: 'auto' }}>Кампании</h3>
    <button className="btn sec" disabled={busy} onClick={() => void find()}>{busy ? 'Поиск…' : 'Найти кампании'}</button></div>
    <p className="small">Группы почти одинаковых записей из разных источников за выбранный период.</p>
    <Ok text={msg} /><Err text={error} />
    {loading ? <p className="small">Загрузка…</p> : data.length === 0 ? <p className="small">Кампаний пока нет.</p> :
      <table><thead><tr><th>Описание</th><th>Записей</th><th>Источники</th><th>Выявлена</th></tr></thead><tbody>
        {data.map(c => <tr key={c.id}><td><b>{c.description || `Кампания № ${c.id}`}</b></td><td>{c.size}</td><td className="small">{c.sources.join(', ') || '—'}</td><td className="small">{fmtDate(c.detectedAt)}</td></tr>)}
      </tbody></table>}</div>;
}

export function ReportButtons({ days }: { days: number }) {
  const [busy, setBusy] = useState<'' | 'csv' | 'pdf'>(''); const [error, setError] = useState('');
  const go = async (k: 'csv' | 'pdf') => { setBusy(k); setError(''); try { await downloadReport(k, days); } catch (e) { setError((e as Error).message); } setBusy(''); };
  return <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
    <button className="btn sec" disabled={busy !== ''} onClick={() => void go('pdf')}>{busy === 'pdf' ? 'Формирование…' : 'Отчёт PDF'}</button>
    <button className="btn sec" disabled={busy !== ''} onClick={() => void go('csv')}>{busy === 'csv' ? 'Формирование…' : 'Выгрузка CSV'}</button>
    {error && <span className="err">{error}</span>}</span>;
}
