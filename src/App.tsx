import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { checkAnswer, orderTitles, parseTest, pointsLabel, typeTitles, type AppData, type Attempt, type OrderMode, type Question, type StoredAnswer, type StoredTest } from './model'
import { loadData, makeAttempt, requestPersistentStorage, saveData, storeTest } from './storage'

type Screen = { name: 'tests' } | { name: 'details'; testId: string } | { name: 'catalog'; testId: string } | { name: 'preview'; testId: string; questionId: string } | { name: 'attempt'; attemptId: string } | { name: 'results'; attemptId: string }
type SortMode = 'start' | 'end' | 'result' | 'progress'
type ResultFilter = 'all' | 'correct' | 'wrong' | 'unanswered'
type Endpoint = { id: string; side: 'left' | 'right' }

const UNIT = '\u001e'
const sortTitles: Record<SortMode, string> = { start: 'По дате начала', end: 'По дате окончания', result: 'По результату', progress: 'По прогрессу' }
const formatNumber = (value: number) => Number.isInteger(value) ? `${value}` : value.toFixed(1).replace('.', ',')
const percent = (value: number) => `${Math.trunc(value * 100)}%`
const formatDate = (value: number) => new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(value)
const plain = (text: string) => text.replace(/[*`#]/g, '').replace(/\n/g, ' ')

export function App() {
  const [data, setData] = useState<AppData>({ tests: [], attempts: [], darkTheme: true })
  const [ready, setReady] = useState(false)
  const [screen, setScreen] = useState<Screen>({ name: 'tests' })
  const [errors, setErrors] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadData().then(stored => { setData(stored); setReady(true); void requestPersistentStorage() })
    history.replaceState({ megatest: true, screen: { name: 'tests' } satisfies Screen }, '')
    const onPopState = (event: PopStateEvent) => setScreen(event.state?.megatest ? event.state.screen : { name: 'tests' })
    addEventListener('popstate', onPopState)
    return () => removeEventListener('popstate', onPopState)
  }, [])
  useEffect(() => { if (ready) void saveData(data) }, [data, ready])
  useEffect(() => { document.documentElement.dataset.theme = data.darkTheme ? 'dark' : 'light' }, [data.darkTheme])

  const navigate = (next: Screen, replace = false) => {
    if (replace) history.replaceState({ megatest: true, screen: next }, '')
    else history.pushState({ megatest: true, screen: next }, '')
    setScreen(next)
  }
  const back = () => history.back()
  const updateAttempt = (id: string, fn: (attempt: Attempt) => Attempt) => setData(current => ({ ...current, attempts: current.attempts.map(item => item.id === id ? fn(item) : item) }))
  const importFile = async (file?: File) => {
    if (!file) return
    const parsed = parseTest(await file.text())
    if (!parsed.test) setErrors(parsed.errors)
    else { setData(current => ({ ...current, tests: [...current.tests, storeTest(parsed.test!)] })); setErrors([]) }
    if (fileInput.current) fileInput.current.value = ''
  }

  if (!ready) return <Shell><Header title="Мегатест" /><Empty title="Загрузка…" text="Открываем данные на этом устройстве" /></Shell>

  if (screen.name === 'tests') return <Shell>
    <Header title="Мегатест" actions={<IconButton label="Переключить тему" onClick={() => setData(value => ({ ...value, darkTheme: !value.darkTheme }))}><Icon name={data.darkTheme ? 'light' : 'dark'} /></IconButton>} />
    {data.tests.length === 0 ? <Empty title="Пока нет тестов" text="Нажмите + и выберите JSON-файл" /> : <main className="page list-page tests-list">{data.tests.map(test => <button key={test.storageId} className="card test-card" onClick={() => navigate({ name: 'details', testId: test.storageId })}>{test.title}</button>)}</main>}
    <input ref={fileInput} hidden type="file" accept="application/json,.json,text/*" onChange={event => void importFile(event.target.files?.[0])} />
    <button className="fab" onClick={() => fileInput.current?.click()} aria-label="Добавить тест"><Icon name="add" /></button>
    {errors.length > 0 && <Modal title="Тест не импортирован" onClose={() => setErrors([])} dismiss="Копировать" onDismissAction={() => void navigator.clipboard?.writeText(errors.join('\n'))} confirm={<button className="primary" onClick={() => setErrors([])}>ОК</button>}><ul className="error-list">{errors.map((error, i) => <li key={`${i}-${error}`}>{error}</li>)}</ul></Modal>}
  </Shell>

  if (screen.name === 'details') {
    const test = data.tests.find(item => item.storageId === screen.testId)
    if (!test) return <Missing onBack={() => navigate({ name: 'tests' }, true)} />
    const attempts = data.attempts.filter(item => item.testId === test.storageId)
    return <Details test={test} attempts={attempts} onBack={back} onCatalog={() => navigate({ name: 'catalog', testId: test.storageId })}
      onStart={mode => { const attempt = makeAttempt(test, attempts, mode); setData(current => ({ ...current, attempts: [...current.attempts, attempt] })); navigate({ name: 'attempt', attemptId: attempt.id }) }}
      onOpen={attempt => navigate({ name: 'results', attemptId: attempt.id })}
      onDeleteTest={() => { setData(current => ({ ...current, tests: current.tests.filter(item => item.storageId !== test.storageId), attempts: current.attempts.filter(item => item.testId !== test.storageId) })); navigate({ name: 'tests' }, true) }} />
  }
  if (screen.name === 'catalog') {
    const test = data.tests.find(item => item.storageId === screen.testId)
    if (!test) return <Missing onBack={() => navigate({ name: 'tests' }, true)} />
    return <Shell><Header title="Все вопросы" back={back} /><main className="page list-page catalog"><h2>Всего баллов: {formatNumber(test.questions.reduce((sum, q) => sum + q.weight, 0))}</h2>{test.questions.map((question, index) => <button className="card question-row" key={question.id} onClick={() => navigate({ name: 'preview', testId: test.storageId, questionId: question.id })}><b>{index + 1}</b><span>{plain(question.text)}</span><strong>{formatNumber(question.weight)} б.</strong></button>)}</main></Shell>
  }
  if (screen.name === 'preview') {
    const test = data.tests.find(item => item.storageId === screen.testId); const question = test?.questions.find(item => item.id === screen.questionId)
    if (!question) return <Missing onBack={() => navigate({ name: 'tests' }, true)} />
    return <QuestionPreview question={question} onBack={back} />
  }

  const attempt = data.attempts.find(item => item.id === screen.attemptId); const test = data.tests.find(item => item.storageId === attempt?.testId)
  if (!attempt || !test) return <Missing onBack={() => navigate({ name: 'tests' }, true)} />
  if (screen.name === 'results') return <Results test={test} attempt={attempt} onBack={back} onContinue={() => navigate({ name: 'attempt', attemptId: attempt.id })}
    onDelete={() => { setData(current => ({ ...current, attempts: current.attempts.filter(item => item.id !== attempt.id) })); navigate({ name: 'details', testId: test.storageId }, true) }} />
  return <AttemptScreen key={`${attempt.id}-${attempt.currentQuestionId}`} test={test} attempt={attempt} onBack={back} onUpdate={fn => updateAttempt(attempt.id, fn)} onFinish={() => navigate({ name: 'results', attemptId: attempt.id }, true)} onDelete={() => { setData(current => ({ ...current, attempts: current.attempts.filter(item => item.id !== attempt.id) })); navigate({ name: 'details', testId: test.storageId }, true) }} />
}

function Shell({ children }: { children: ReactNode }) { return <div className="app-shell">{children}</div> }
function Header({ title, back, actions }: { title: string; back?: () => void; actions?: ReactNode }) { return <header className="top-bar">{back && <IconButton label="Назад" onClick={back}><Icon name="back" /></IconButton>}<h1>{title}</h1><div className="header-actions">{actions}</div></header> }
function IconButton({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) { return <button className="icon-button" onClick={onClick} aria-label={label} title={label}>{children}</button> }
function Icon({ name }: { name: 'back' | 'settings' | 'list' | 'delete' | 'light' | 'dark' | 'add' | 'schedule' | 'check' }) {
  const paths: Record<typeof name, string> = {
    back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.42-1.41L7.83 13H20v-2Z', settings: 'M19.43 12.98c.04-.32.07-.65.07-.98s-.03-.66-.08-.98l2.11-1.65-2-3.46-2.49 1a7.2 7.2 0 0 0-1.69-.98L15 3.27h-4l-.4 2.66c-.61.25-1.17.59-1.69.98l-2.49-1-2 3.46 2.11 1.65c-.04.32-.08.66-.08.98s.03.66.08.98l-2.11 1.65 2 3.46 2.49-1c.52.4 1.08.73 1.69.98l.4 2.66h4l.4-2.66c.61-.25 1.17-.58 1.69-.98l2.49 1 2-3.46-2.15-1.65ZM13 15.5A3.5 3.5 0 1 1 13 8a3.5 3.5 0 0 1 0 7.5Z',
    list: 'M4 10.5h3v3H4v-3Zm0-6h3v3H4v-3Zm0 12h3v3H4v-3ZM9 11h11v2H9v-2Zm0-6h11v2H9V5Zm0 12h11v2H9v-2Z', delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12Zm3.5-7.5 1.4-1.4L12 11.2l1.1-1.1 1.4 1.4-1.1 1.1 1.1 1.1-1.4 1.4L12 14l-1.1 1.1-1.4-1.4 1.1-1.1-1.1-1.1ZM15.5 4l-1-1h-5l-1 1H5v2h14V4h-3.5Z', light: 'M6.76 4.84 5.34 3.42 3.93 4.83l1.42 1.42 1.41-1.41ZM4 11H1v2h3v-2Zm9-9h-2v3h2V2Zm7.07 2.83-1.41-1.41-1.42 1.42 1.41 1.41 1.42-1.42ZM17.24 19.16l1.42 1.42 1.41-1.41-1.42-1.42-1.41 1.41ZM20 11v2h3v-2h-3ZM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm-1 12v3h2v-3h-2ZM3.93 19.17l1.41 1.41 1.42-1.42-1.41-1.41-1.42 1.42Z', dark: 'M12.1 2.99A9 9 0 1 0 21 13.9 7 7 0 0 1 12.1 3Z', add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z', schedule: 'M11.99 2A10 10 0 1 0 12 22 10 10 0 0 0 12 2Zm1 11h-5V11h3V6h2v7Z', check: 'm9 16.2-4.2-4.2-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z'
  }
  return <svg className="material-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
}
function Empty({ title, text }: { title: string; text: string }) { return <section className="empty-state"><h2>{title}</h2><p>{text}</p></section> }
function Missing({ onBack }: { onBack: () => void }) { return <Shell><Header title="Мегатест" /><Empty title="Данные не найдены" text="Вернитесь к списку тестов" /><button className="primary missing-back" onClick={onBack}>К тестам</button></Shell> }

function Details({ test, attempts, onBack, onCatalog, onStart, onOpen, onDeleteTest }: { test: StoredTest; attempts: Attempt[]; onBack: () => void; onCatalog: () => void; onStart: (mode: OrderMode) => void; onOpen: (attempt: Attempt) => void; onDeleteTest: () => void }) {
  const [start, setStart] = useState(false); const [settings, setSettings] = useState(false); const [confirmDelete, setConfirmDelete] = useState(false)
  const [sort, setSort] = useState<SortMode>('start'); const [ascending, setAscending] = useState(false)
  const answers = attempts.flatMap(item => item.answers); const correct = answers.filter(item => item.correct)
  const accuracy = answers.length ? correct.length / answers.length : 0; const weighted = answers.length ? correct.reduce((s, a) => s + a.weight, 0) / answers.reduce((s, a) => s + a.weight, 0) : 0
  const completion = attempts.length ? attempts.reduce((s, a) => s + a.answers.length / test.questions.length, 0) / attempts.length : 0
  const sorted = [...attempts].sort((a, b) => {
    const value = (item: Attempt) => sort === 'start' ? item.startedAt : sort === 'end' ? (item.completedAt ?? Number.MAX_SAFE_INTEGER) : sort === 'result' ? (item.answers.length ? item.answers.filter(x => x.correct).length / item.answers.length : 0) : item.answers.length
    return (value(a) - value(b)) * (ascending ? 1 : -1)
  })
  return <Shell><Header title={test.title} back={onBack} actions={<><IconButton label="Все вопросы" onClick={onCatalog}><Icon name="list" /></IconButton><IconButton label="Настройки" onClick={() => setSettings(true)}><Icon name="settings" /></IconButton></>} />
    <main className="page list-page bottom-space"><section className="card stats-card"><h2>Общая статистика</h2><StatLine label="Верные ответы" value={percent(accuracy)} tone="success" /><StatLine label="Неверные ответы" value={percent(answers.length ? 1 - accuracy : 0)} tone="danger" /><StatLine label="Точность по баллам" value={percent(weighted)} /><StatLine label="Среднее прохождение" value={percent(completion)} /></section>
      <h2 className="section-title">Попытки</h2>{sorted.length === 0 && <p className="muted">Попыток пока нет</p>}{sorted.map(item => { const ratio = item.answers.length ? item.answers.filter(answer => answer.correct).length / item.answers.length : 0; return <button className="card attempt-card" key={item.id} onClick={() => onOpen(item)}><span className="attempt-number">{item.number}{!item.completedAt && <Icon name="schedule" />}</span><small>{formatDate(item.startedAt)}</small><span>{item.answers.length}/{test.questions.length} · {percent(ratio)}</span></button> })}</main>
    <button className="extended-fab" onClick={() => setStart(true)}><Icon name="add" />Новая попытка</button>
    {start && <OrderPicker title="Порядок вопросов" initial="direct" confirmText="Начать" onClose={() => setStart(false)} onApply={mode => { setStart(false); onStart(mode) }} />}
    {settings && <SortDialog sort={sort} ascending={ascending} onClose={() => setSettings(false)} onDelete={() => { setSettings(false); setConfirmDelete(true) }} onApply={(nextSort, asc) => { setSort(nextSort); setAscending(asc); setSettings(false) }} />}
    {confirmDelete && <Confirm title="Удалить тест?" text="Тест и все его попытки будут удалены без возможности восстановления." onClose={() => setConfirmDelete(false)} onConfirm={onDeleteTest} />}
  </Shell>
}
function StatLine({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'danger' }) { return <div className={`stat-line ${tone ?? ''}`}><span>{label}</span><b>{value}</b></div> }
function SortDialog({ sort, ascending, onClose, onDelete, onApply }: { sort: SortMode; ascending: boolean; onClose: () => void; onDelete: () => void; onApply: (sort: SortMode, ascending: boolean) => void }) {
  const [selected, setSelected] = useState(sort); const [asc, setAsc] = useState(ascending)
  return <Modal title="Сортировка попыток" onClose={onClose} confirm={<button className="primary" onClick={() => onApply(selected, asc)}>Применить</button>}><RadioList values={Object.keys(sortTitles) as SortMode[]} selected={selected} labels={sortTitles} onChange={setSelected} /><hr /><RadioList values={['up', 'down'] as const} selected={asc ? 'up' : 'down'} labels={{ up: 'По возрастанию', down: 'По убыванию' }} onChange={value => setAsc(value === 'up')} /><hr /><button className="delete-test" onClick={onDelete}><Icon name="delete" />Удалить тест</button></Modal>
}

function QuestionPreview({ question, onBack }: { question: Question; onBack: () => void }) {
  const [show, setShow] = useState(false)
  return <Shell><Header title="Вопрос" back={onBack} /><main className="preview-page"><div className="preview-scroll"><div className="preview-meta"><b>{typeTitles[question.type]}</b><strong>{pointsLabel(question.weight)}</strong></div><Markdown text={question.text} className="question-title" /><QuestionInteraction question={question} payload="" checked={show} preview reveal={show} onPayload={() => {}} /></div><button className="primary bottom-action" onClick={() => setShow(value => !value)}>{show ? 'Скрыть правильный ответ' : 'Показать правильный ответ'}</button></main></Shell>
}

function AttemptScreen({ test, attempt, onBack, onUpdate, onFinish, onDelete }: { test: StoredTest; attempt: Attempt; onBack: () => void; onUpdate: (fn: (attempt: Attempt) => Attempt) => void; onFinish: () => void; onDelete: () => void }) {
  const [settings, setSettings] = useState(false); const [confirmDelete, setConfirmDelete] = useState(false); const current = test.questions.find(q => q.id === attempt.currentQuestionId) ?? test.questions[0]; const index = test.questions.findIndex(q => q.id === current.id); const stored = attempt.answers.find(a => a.questionId === current.id)
  const submit = (payload: string) => onUpdate(value => { if (value.answers.some(answer => answer.questionId === current.id)) return value; const answer: StoredAnswer = { questionId: current.id, payload, correct: checkAnswer(current, payload), weight: current.weight, answeredAt: Date.now() }; const answers = [...value.answers, answer]; return { ...value, answers, completedAt: answers.length === test.questions.length ? Date.now() : value.completedAt } })
  const next = () => { const answered = new Set(attempt.answers.map(a => a.questionId)); const nextId = attempt.orders[attempt.orderMode].find(id => !answered.has(id)); if (!nextId) onFinish(); else onUpdate(value => ({ ...value, currentQuestionId: nextId })) }
  return <Shell><Header title="" back={onBack} actions={<IconButton label="Порядок вопросов" onClick={() => setSettings(true)}><Icon name="settings" /></IconButton>} /><ActiveQuestion question={current} progress={`${index + 1}/${test.questions.length}`} stored={stored} onSubmit={submit} onNext={next} onMarkCorrect={() => onUpdate(value => ({ ...value, answers: value.answers.map(answer => answer.questionId === current.id ? { ...answer, correct: true, manuallyCorrected: true } : answer) }))} />
    {settings && <OrderPicker title="Настройки попытки" initial={attempt.orderMode} confirmText="Применить" onClose={() => setSettings(false)} onApply={mode => { const answered = new Set(attempt.answers.map(a => a.questionId)); const nextId = attempt.orders[mode].find(id => !answered.has(id)) ?? attempt.currentQuestionId; onUpdate(value => ({ ...value, orderMode: mode, currentQuestionId: nextId })); setSettings(false) }} onDelete={() => { setSettings(false); setConfirmDelete(true) }} />}{confirmDelete && <Confirm title={`Удалить попытку ${attempt.number}?`} text="Результаты попытки будут удалены без возможности восстановления." onClose={() => setConfirmDelete(false)} onConfirm={onDelete} />}</Shell>
}
function ActiveQuestion({ question, progress, stored, onSubmit, onNext, onMarkCorrect }: { question: Question; progress: string; stored?: StoredAnswer; onSubmit: (payload: string) => void; onNext: () => void; onMarkCorrect: () => void }) {
  const [payload, setPayload] = useState(''); const [confirmManual, setConfirmManual] = useState(false); const effective = stored?.payload ?? payload; const textMode = question.type === 'text_input'
  return <main className={`active-question ${textMode ? 'text-mode' : ''}`}><div className="question-scroll"><div className="question-top"><div className="question-meta"><b>{progress}</b><strong>{pointsLabel(question.weight)}</strong></div><Markdown text={question.text} className="question-title" /></div><div className="answer-bottom"><QuestionInteraction question={question} payload={effective} checked={Boolean(stored)} correct={stored?.correct} onPayload={setPayload} onRequestManual={() => setConfirmManual(true)} /></div></div><button className="primary bottom-action" disabled={!stored && !payload.trim()} onClick={() => stored ? onNext() : onSubmit(payload)}>{stored ? 'Дальше' : 'Ответить'}</button>{confirmManual && <Confirm title="Отметить вариант верным?" text="Введённый ответ будет считаться верным только в этой попытке." confirmText="Отметить" onClose={() => setConfirmManual(false)} onConfirm={() => { onMarkCorrect(); setConfirmManual(false) }} />}</main>
}

function QuestionInteraction({ question, payload, checked, correct, preview = false, reveal = false, onPayload, onRequestManual }: { question: Question; payload: string; checked: boolean; correct?: boolean; preview?: boolean; reveal?: boolean; onPayload: (value: string) => void; onRequestManual?: () => void }) {
  if (question.type === 'single_choice' || question.type === 'single_choice_any') return <div className="answers options">{question.options?.map(option => { const chosen = payload === option.id; const right = (checked || reveal) && question.correctOptionIds?.includes(option.id); const wrong = checked && !preview && chosen && !right; return <button disabled={checked || preview} className={`answer-option ${chosen ? 'selected' : ''} ${right ? 'correct' : ''} ${wrong ? 'wrong' : ''}`} key={option.id} onClick={() => onPayload(option.id)}><span className={`radio-control ${chosen ? 'checked' : ''}`} /> <Markdown text={option.text} /></button> })}</div>
  if (question.type === 'multiple_choice') {
    const selected = new Set(payload ? payload.split(UNIT) : [])
    return <div className="answers options">{question.options?.map(option => { const chosen = selected.has(option.id); const right = (checked || reveal) && question.correctOptionIds?.includes(option.id); const wrong = checked && !preview && chosen && !right; return <button disabled={checked || preview} className={`answer-option ${chosen ? 'selected' : ''} ${right ? 'correct' : ''} ${wrong ? 'wrong' : ''}`} key={option.id} onClick={() => { chosen ? selected.delete(option.id) : selected.add(option.id); onPayload([...selected].sort().join(UNIT)) }}><span className={`check-control ${chosen ? 'checked' : ''}`}>{chosen && <Icon name="check" />}</span><Markdown text={option.text} /></button> })}</div>
  }
  if (question.type === 'text_input') {
    if (preview) return reveal ? <div className="preview-text-answers">{question.acceptedAnswers?.map(answer => <p key={answer}>• {answer}</p>)}</div> : <p className="muted">Ответ вводится в текстовое поле</p>
    return <div className="answers text-answers"><label className={`text-field ${checked ? correct ? 'correct' : 'wrong' : ''}`}><span>Ваш ответ</span><textarea rows={2} readOnly={checked} value={payload} onChange={event => onPayload(event.target.value)} /></label>{checked && !correct && <div className="correct-answers"><b>Правильные ответы</b>{question.acceptedAnswers?.map(answer => <div key={answer}><span>{answer}</span><button onClick={onRequestManual} aria-label="Отметить введённый ответ верным"><Icon name="check" /></button></div>)}</div>}</div>
  }
  if (preview) return <PreviewMatching question={question} reveal={reveal} />
  return <Matching question={question} payload={payload} checked={checked} onChange={onPayload} />
}

function PreviewMatching({ question, reveal }: { question: Question; reveal: boolean }) { return <div><div className="preview-matching"><div>{question.leftItems?.map(item => <span key={item.id}>{item.text}</span>)}</div><div>{question.rightItems?.map(item => <span key={item.id}>{item.text}</span>)}</div></div>{reveal && <div className="preview-pairs">{question.correctPairs?.map(pair => <p key={`${pair.leftId}-${pair.rightId}`}>{question.leftItems?.find(x => x.id === pair.leftId)?.text} → {question.rightItems?.find(x => x.id === pair.rightId)?.text}</p>)}</div>}</div> }
function Matching({ question, payload, checked, onChange }: { question: Question; payload: string; checked: boolean; onChange: (payload: string) => void }) {
  const root = useRef<HTMLDivElement>(null); const suppressClick = useRef(false); const [active, setActive] = useState<Endpoint>(); const [drag, setDrag] = useState<{ source: Endpoint; x: number; y: number }>(); const [, setLayout] = useState(0)
  const selected = useMemo(() => new Set(payload ? payload.split(UNIT) : []), [payload]); const correct = new Set((question.correctPairs ?? []).map(pair => `${pair.leftId}::${pair.rightId}`))
  useEffect(() => { const observer = new ResizeObserver(() => setLayout(value => value + 1)); if (root.current) observer.observe(root.current); return () => observer.disconnect() }, [])
  const connect = (a: Endpoint, b: Endpoint) => {
    if (a.side === b.side) return; const left = a.side === 'left' ? a.id : b.id; const right = a.side === 'right' ? a.id : b.id; const key = `${left}::${right}`; const next = new Set(selected)
    if (next.has(key)) next.delete(key)
    else { if (question.connectionMode === 'one_to_one') [...next].forEach(pair => { if (pair.startsWith(`${left}::`) || pair.endsWith(`::${right}`)) next.delete(pair) }); else [...next].forEach(pair => { if (pair.endsWith(`::${right}`)) next.delete(pair) }); next.add(key) }
    onChange([...next].sort().join(UNIT)); setActive(undefined)
  }
  const tap = (endpoint: Endpoint) => { if (checked) return; if (suppressClick.current) { suppressClick.current = false; return } if (!active || active.side === endpoint.side) setActive(active?.id === endpoint.id && active.side === endpoint.side ? undefined : endpoint); else connect(active, endpoint) }
  const pointer = (event: ReactPointerEvent, source: Endpoint) => { if (checked) return; event.currentTarget.setPointerCapture(event.pointerId); const rect = root.current!.getBoundingClientRect(); setDrag({ source, x: event.clientX - rect.left, y: event.clientY - rect.top }) }
  const move = (event: ReactPointerEvent) => { if (!drag) return; const rect = root.current!.getBoundingClientRect(); setDrag({ ...drag, x: event.clientX - rect.left, y: event.clientY - rect.top }) }
  const end = (event: ReactPointerEvent) => { if (!drag) return; const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-match-side]'); if (target?.dataset.matchSide && target.dataset.matchId && target.dataset.matchSide !== drag.source.side) { suppressClick.current = true; connect(drag.source, { side: target.dataset.matchSide as 'left' | 'right', id: target.dataset.matchId }) } setDrag(undefined) }
  const rootRect = root.current?.getBoundingClientRect(); const point = (side: 'left' | 'right', id: string) => { const el = root.current?.querySelector<HTMLElement>(`[data-match-side="${side}"][data-match-id="${CSS.escape(id)}"]`); const r = el?.getBoundingClientRect(); return r && rootRect ? { x: side === 'left' ? r.right - rootRect.left : r.left - rootRect.left, y: r.top + r.height / 2 - rootRect.top } : undefined }
  const pairs = checked ? new Set([...selected, ...correct]) : selected
  return <div className="matching" ref={root} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(undefined)}><svg className="match-lines">{[...pairs].map(key => { const [left, right] = key.split('::'); const a = point('left', left), b = point('right', right); if (!a || !b) return null; const selectedPair = selected.has(key); const good = correct.has(key); return <g key={key} className={checked ? good ? 'line-correct' : 'line-wrong' : ''}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={checked && good && !selectedPair ? 'dashed' : ''} /><polyline points={`${b.x - 9},${b.y - 6} ${b.x},${b.y} ${b.x - 9},${b.y + 6}`} /></g> })}{drag && (() => { const start = point(drag.source.side, drag.source.id); return start ? <line className="dragging-line" x1={start.x} y1={start.y} x2={drag.x} y2={drag.y} /> : null })()}</svg><div className="match-column">{question.leftItems?.map(item => <button key={item.id} data-match-side="left" data-match-id={item.id} disabled={checked} className={active?.side === 'left' && active.id === item.id ? 'active' : ''} onClick={() => tap({ id: item.id, side: 'left' })} onPointerDown={event => pointer(event, { id: item.id, side: 'left' })}>{item.text}</button>)}</div><div className="match-column">{question.rightItems?.map(item => <button key={item.id} data-match-side="right" data-match-id={item.id} disabled={checked} className={active?.side === 'right' && active.id === item.id ? 'active' : ''} onClick={() => tap({ id: item.id, side: 'right' })} onPointerDown={event => pointer(event, { id: item.id, side: 'right' })}>{item.text}</button>)}</div></div>
}

function Results({ test, attempt, onBack, onContinue, onDelete }: { test: StoredTest; attempt: Attempt; onBack: () => void; onContinue: () => void; onDelete: () => void }) {
  const [filter, setFilter] = useState<ResultFilter>('all'); const [expanded, setExpanded] = useState<string>(); const [settings, setSettings] = useState(false); const [confirmDelete, setConfirmDelete] = useState(false); const byId = new Map(attempt.answers.map(a => [a.questionId, a])); const inProgress = !attempt.completedAt
  const filtered = test.questions.filter(q => { const answer = byId.get(q.id); return filter === 'all' || filter === 'correct' && answer?.correct || filter === 'wrong' && answer?.correct === false || filter === 'unanswered' && !answer })
  const correct = attempt.answers.filter(a => a.correct); const countAccuracy = attempt.answers.length ? correct.length / attempt.answers.length : 0; const weightAccuracy = attempt.answers.length ? correct.reduce((s, a) => s + a.weight, 0) / attempt.answers.reduce((s, a) => s + a.weight, 0) : 0; const earned = correct.reduce((s, a) => s + a.weight, 0); const total = test.questions.reduce((s, q) => s + q.weight, 0)
  const filters: ResultFilter[] = inProgress ? ['all', 'correct', 'wrong', 'unanswered'] : ['all', 'correct', 'wrong']; const labels: Record<ResultFilter, string> = { all: 'Все', correct: 'Верные', wrong: 'Неверные', unanswered: 'Неотвеченные' }
  return <Shell><Header title={`Статистика · ${attempt.number}`} back={onBack} actions={<IconButton label="Настройки попытки" onClick={() => setSettings(true)}><Icon name="settings" /></IconButton>} /><main className={`page list-page results-page ${inProgress ? 'bottom-space' : ''}`}><section className="card stats-card">{inProgress && <><h2>Попытка продолжается</h2><StatLine label="Отвечено" value={`${attempt.answers.length}/${test.questions.length}`} /></>}<StatLine label="Верно" value={`${correct.length}`} tone="success" /><StatLine label="Неверно" value={`${attempt.answers.length - correct.length}`} tone="danger" /><StatLine label="Точность по вопросам" value={percent(countAccuracy)} /><StatLine label="Точность по баллам" value={percent(weightAccuracy)} /><StatLine label="Баллы" value={`${formatNumber(earned)}/${formatNumber(total)}`} /></section><div className="filters">{filters.map(item => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{labels[item]}</button>)}</div>{filtered.map(question => { const answer = byId.get(question.id); const open = expanded === question.id; return <button className="card result-question" key={question.id} onClick={() => setExpanded(open ? undefined : question.id)}><div className="result-row"><b>{test.questions.indexOf(question) + 1}</b><span className={open ? '' : 'clamp'}>{plain(question.text)}</span><strong className={answer?.correct ? 'success' : answer ? 'danger' : 'muted'}>{answer?.correct ? '✓' : answer ? '✕' : '—'}</strong></div>{open && <div className="result-expanded">{!answer ? <p className="muted">Ответа нет</p> : <>{!answer.correct && <><b>Ответ пользователя</b><p>{renderPayload(question, answer.payload)}</p></>}<b>Правильный ответ</b><p className="success">{renderCorrect(question)}</p>{answer.manuallyCorrected && <p className="primary-text">Отмечено пользователем как верное</p>}</>}</div>}</button> })}</main>{inProgress && <button className="extended-fab continue" onClick={onContinue}>Продолжить попытку</button>}{settings && <Modal title="Настройки попытки" onClose={() => setSettings(false)} confirm={<button className="primary" onClick={() => setSettings(false)}>Готово</button>}><button className="delete-test" onClick={() => { setSettings(false); setConfirmDelete(true) }}><Icon name="delete" />Удалить попытку</button></Modal>}{confirmDelete && <Confirm title={`Удалить попытку ${attempt.number}?`} text="Результаты попытки будут удалены без возможности восстановления." onClose={() => setConfirmDelete(false)} onConfirm={onDelete} />}</Shell>
}
function renderPayload(question: Question, payload: string) { if (question.type === 'text_input') return payload; if (question.type === 'matching') return payload.split(UNIT).map(pair => { const [l, r] = pair.split('::'); return `${question.leftItems?.find(x => x.id === l)?.text} → ${question.rightItems?.find(x => x.id === r)?.text}` }).join('\n'); return payload.split(UNIT).map(id => question.options?.find(x => x.id === id)?.text ?? id).join(', ') }
function renderCorrect(question: Question) { if (question.type === 'text_input') return question.acceptedAnswers?.join(', ') ?? ''; if (question.type === 'matching') return question.correctPairs?.map(pair => `${question.leftItems?.find(x => x.id === pair.leftId)?.text} → ${question.rightItems?.find(x => x.id === pair.rightId)?.text}`).join('\n') ?? ''; return question.options?.filter(x => question.correctOptionIds?.includes(x.id)).map(x => x.text).join(', ') ?? '' }

function Markdown({ text, className = '' }: { text: string; className?: string }) { const chunks = text.split('```'); return <div className={`markdown ${className}`}>{chunks.map((chunk, index) => index % 2 ? <pre key={index}>{chunk.trim()}</pre> : <span key={index}>{inlineMarkdown(chunk.trim())}</span>)}</div> }
function inlineMarkdown(text: string) { const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g); return parts.map((part, i) => part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') && part.endsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : <span key={i}>{part.replace(/^# /gm, '')}</span>) }
function RadioList<T extends string>({ values, selected, labels, onChange }: { values: readonly T[]; selected: T; labels: Record<T, string>; onChange: (value: T) => void }) { return <div className="radio-list">{values.map(item => <label key={item}><input type="radio" checked={selected === item} onChange={() => onChange(item)} />{labels[item]}</label>)}</div> }
function OrderPicker({ title, initial, confirmText, onClose, onApply, onDelete }: { title: string; initial: OrderMode; confirmText: string; onClose: () => void; onApply: (mode: OrderMode) => void; onDelete?: () => void }) { const [mode, setMode] = useState(initial); return <Modal title={title} onClose={onClose} confirm={<button className="primary" onClick={() => onApply(mode)}>{confirmText}</button>}><RadioList values={Object.keys(orderTitles) as OrderMode[]} selected={mode} labels={orderTitles} onChange={setMode} />{onDelete && <><hr /><button className="delete-test" onClick={onDelete}><Icon name="delete" />Удалить попытку</button></>}</Modal> }
function Confirm({ title, text, confirmText = 'Удалить', onClose, onConfirm }: { title: string; text: string; confirmText?: string; onClose: () => void; onConfirm: () => void }) { return <Modal title={title} onClose={onClose} confirm={<button className="primary" onClick={onConfirm}>{confirmText}</button>}><p>{text}</p></Modal> }
function Modal({ title, children, onClose, dismiss = 'Отмена', onDismissAction, confirm }: { title: string; children: ReactNode; onClose: () => void; dismiss?: string; onDismissAction?: () => void; confirm?: ReactNode }) { return <div className="modal-backdrop" onPointerDown={event => event.target === event.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true"><h2>{title}</h2><div className="modal-body">{children}</div><div className="modal-actions"><button className="text-button" onClick={onDismissAction ?? onClose}>{dismiss}</button>{confirm}</div></section></div> }
