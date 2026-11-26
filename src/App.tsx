import { useEffect, useRef, useState, type ReactNode } from 'react'
import { checkAnswer, orderTitles, parseTest, pointsLabel, typeTitles, type AppData, type Attempt, type OrderMode, type Question, type StoredAnswer, type StoredTest } from './model'
import { loadData, makeAttempt, requestPersistentStorage, saveData, storeTest } from './storage'

type Screen = { name: 'tests' } | { name: 'details'; testId: string } | { name: 'catalog'; testId: string } | { name: 'preview'; testId: string; questionId: string } | { name: 'attempt'; attemptId: string } | { name: 'results'; attemptId: string }
const formatDate = (timestamp?: number) => timestamp ? new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }).format(timestamp) : 'Не завершена'
const IconButton = ({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) => <button className="icon-button" onClick={onClick} aria-label={label} title={label}>{children}</button>

export function App() {
  const [data, setData] = useState<AppData>({ tests: [], attempts: [], darkTheme: true })
  const [ready, setReady] = useState(false)
  const [screen, setScreen] = useState<Screen>({ name: 'tests' })
  const [errors, setErrors] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    loadData().then(stored => { setData(stored); setReady(true); void requestPersistentStorage() })
  }, [])
  useEffect(() => { if (ready) void saveData(data) }, [data, ready])
  useEffect(() => { document.documentElement.dataset.theme = data.darkTheme ? 'dark' : 'light' }, [data.darkTheme])
  const updateAttempt = (id: string, update: (attempt: Attempt) => Attempt) => setData(current => ({ ...current, attempts: current.attempts.map(attempt => attempt.id === id ? update(attempt) : attempt) }))
  const goBack = () => {
    if (screen.name === 'details') setScreen({ name: 'tests' })
    else if (screen.name === 'catalog') setScreen({ name: 'details', testId: screen.testId })
    else if (screen.name === 'preview') setScreen({ name: 'catalog', testId: screen.testId })
    else if (screen.name === 'attempt' || screen.name === 'results') { const attempt = data.attempts.find(item => item.id === screen.attemptId); setScreen(attempt ? { name: 'details', testId: attempt.testId } : { name: 'tests' }) }
  }
  const importFile = async (file?: File) => {
    if (!file) return
    const parsed = parseTest(await file.text())
    if (!parsed.test) setErrors(parsed.errors)
    else { setData(current => ({ ...current, tests: [storeTest(parsed.test!), ...current.tests] })); setErrors([]) }
    if (fileInput.current) fileInput.current.value = ''
  }

  if (!ready) return <div className="app-shell"><Header title="Мегатест" /><Empty title="Загрузка…" text="Открываем данные на этом устройстве" /></div>

  if (screen.name === 'tests') return <div className="app-shell">
    <Header title="Мегатест" actions={<IconButton label="Переключить тему" onClick={() => setData(value => ({ ...value, darkTheme: !value.darkTheme }))}>{data.darkTheme ? '☀' : '☾'}</IconButton>} />
    <main className="page list-page">{data.tests.length === 0 ? <Empty title="Пока нет тестов" text="Нажмите + и выберите JSON-файл" /> : data.tests.map(test => {
      const attempts = data.attempts.filter(attempt => attempt.testId === test.storageId)
      return <button key={test.storageId} className="card test-card" onClick={() => setScreen({ name: 'details', testId: test.storageId })}><strong>{test.title}</strong><span>{test.questions.length} вопросов · {attempts.length} попыток</span></button>
    })}</main>
    <input ref={fileInput} hidden type="file" accept="application/json,.json" onChange={event => importFile(event.target.files?.[0])} />
    <button className="fab" onClick={() => fileInput.current?.click()} aria-label="Добавить тест">+</button>
    {errors.length > 0 && <Modal title="Ошибка импорта" onClose={() => setErrors([])}><ul className="error-list">{errors.map(error => <li key={error}>{error}</li>)}</ul></Modal>}
  </div>

  if (screen.name === 'details') {
    const test = data.tests.find(item => item.storageId === screen.testId)
    if (!test) return <Empty title="Тест не найден" text="Вернитесь к списку тестов" />
    return <Details test={test} attempts={data.attempts.filter(attempt => attempt.testId === test.storageId)} onBack={goBack} onCatalog={() => setScreen({ name: 'catalog', testId: test.storageId })}
      onStart={mode => { const attempt = makeAttempt(test, data.attempts.filter(item => item.testId === test.storageId), mode); setData(current => ({ ...current, attempts: [...current.attempts, attempt] })); setScreen({ name: 'attempt', attemptId: attempt.id }) }}
      onOpen={attempt => setScreen(attempt.completedAt ? { name: 'results', attemptId: attempt.id } : { name: 'attempt', attemptId: attempt.id })}
      onDeleteAttempt={id => setData(current => ({ ...current, attempts: current.attempts.filter(attempt => attempt.id !== id) }))}
      onDeleteTest={() => { if (confirm(`Удалить тест «${test.title}» и все попытки?`)) { setData(current => ({ ...current, tests: current.tests.filter(item => item.storageId !== test.storageId), attempts: current.attempts.filter(item => item.testId !== test.storageId) })); setScreen({ name: 'tests' }) } }} />
  }
  if (screen.name === 'catalog') {
    const test = data.tests.find(item => item.storageId === screen.testId)!
    return <div className="app-shell"><Header title="Все вопросы" back={goBack} /><main className="page list-page">{test.questions.map((question, index) => <button className="card question-row" key={question.id} onClick={() => setScreen({ name: 'preview', testId: test.storageId, questionId: question.id })}><span><b>{index + 1}.</b> {plain(question.text).slice(0, 90)}</span><b>{question.weight}B</b></button>)}</main></div>
  }
  if (screen.name === 'preview') {
    const test = data.tests.find(item => item.storageId === screen.testId)!; const question = test.questions.find(item => item.id === screen.questionId)!
    return <div className="app-shell"><Header title="Просмотр вопроса" back={goBack} /><main className="page"><QuestionView question={question} preview /></main></div>
  }
  const attempt = data.attempts.find(item => item.id === screen.attemptId); const test = data.tests.find(item => item.storageId === attempt?.testId)
  if (!attempt || !test) return <Empty title="Попытка не найдена" text="Вернитесь к списку тестов" />
  if (screen.name === 'results') return <Results test={test} attempt={attempt} onBack={goBack} onContinue={() => setScreen({ name: 'attempt', attemptId: attempt.id })} />
  return <AttemptScreen test={test} attempt={attempt} onBack={goBack} onUpdate={fn => updateAttempt(attempt.id, fn)} onFinish={() => setScreen({ name: 'results', attemptId: attempt.id })} />
}

const plain = (text: string) => text.replace(/[*`#]/g, '')
function Header({ title, back, actions }: { title: string; back?: () => void; actions?: ReactNode }) { return <header className="top-bar">{back && <IconButton label="Назад" onClick={back}>←</IconButton>}<h1>{title}</h1><div className="header-actions">{actions}</div></header> }
function Empty({ title, text }: { title: string; text: string }) { return <section className="empty-state"><h2>{title}</h2><p>{text}</p></section> }

function Details({ test, attempts, onBack, onCatalog, onStart, onOpen, onDeleteAttempt, onDeleteTest }: { test: StoredTest; attempts: Attempt[]; onBack: () => void; onCatalog: () => void; onStart: (mode: OrderMode) => void; onOpen: (attempt: Attempt) => void; onDeleteAttempt: (id: string) => void; onDeleteTest: () => void }) {
  const [start, setStart] = useState(false); const [mode, setMode] = useState<OrderMode>('direct'); const answers = attempts.flatMap(attempt => attempt.answers); const correct = answers.filter(answer => answer.correct).length
  const completion = attempts.length ? attempts.reduce((sum, attempt) => sum + attempt.answers.length / test.questions.length, 0) / attempts.length * 100 : 0
  return <div className="app-shell"><Header title={test.title} back={onBack} actions={<><IconButton label="Все вопросы" onClick={onCatalog}>☷</IconButton><IconButton label="Удалить тест" onClick={onDeleteTest}>⚙</IconButton></>} />
    <main className="page list-page bottom-space"><section className="card stats-card"><h2>Статистика</h2><div className="stats-grid"><Stat value={`${answers.length ? Math.round(correct / answers.length * 100) : 0}%`} label="верных" /><Stat value={`${answers.length ? Math.round((answers.length - correct) / answers.length * 100) : 0}%`} label="неверных" /><Stat value={`${Math.round(completion)}%`} label="прохождения" /></div></section>
      <h2 className="section-title">Попытки</h2>{attempts.length === 0 && <p className="muted">Попыток пока нет</p>}
      {[...attempts].sort((a, b) => b.startedAt - a.startedAt).map(attempt => { const result = attempt.answers.length ? Math.round(attempt.answers.filter(answer => answer.correct).length / attempt.answers.length * 100) : 0; return <article className="card attempt-card" key={attempt.id}><button className="attempt-main" onClick={() => onOpen(attempt)}><span><strong>Попытка {attempt.number}</strong><small>{formatDate(attempt.startedAt)}</small></span><span className="attempt-result"><strong>{result}%</strong><small>{attempt.answers.length}/{test.questions.length}</small></span></button><button className="delete-mini" aria-label="Удалить попытку" onClick={() => confirm('Удалить попытку?') && onDeleteAttempt(attempt.id)}>×</button></article> })}
    </main><button className="extended-fab" onClick={() => setStart(true)}>＋ Новая попытка</button>
    {start && <Modal title="Новая попытка" onClose={() => setStart(false)} actions={<button className="primary" onClick={() => onStart(mode)}>Начать</button>}><RadioModes mode={mode} setMode={setMode} /></Modal>}
  </div>
}
function Stat({ value, label }: { value: string; label: string }) { return <div><strong>{value}</strong><span>{label}</span></div> }
function RadioModes({ mode, setMode }: { mode: OrderMode; setMode: (mode: OrderMode) => void }) { return <div className="radio-list">{(Object.keys(orderTitles) as OrderMode[]).map(item => <label key={item}><input type="radio" checked={mode === item} onChange={() => setMode(item)} />{orderTitles[item]}</label>)}</div> }

function AttemptScreen({ test, attempt, onBack, onUpdate, onFinish }: { test: StoredTest; attempt: Attempt; onBack: () => void; onUpdate: (fn: (attempt: Attempt) => Attempt) => void; onFinish: () => void }) {
  const [settings, setSettings] = useState(false); const answered = new Set(attempt.answers.map(answer => answer.questionId)); const current = test.questions.find(question => question.id === attempt.currentQuestionId) ?? test.questions[0]; const index = test.questions.findIndex(question => question.id === current.id); const stored = attempt.answers.find(answer => answer.questionId === current.id)
  const submit = (payload: string) => onUpdate(value => { if (value.answers.some(answer => answer.questionId === current.id)) return value; const answer: StoredAnswer = { questionId: current.id, payload, correct: checkAnswer(current, payload), weight: current.weight, answeredAt: Date.now() }; const answers = [...value.answers, answer]; return { ...value, answers, completedAt: answers.length === test.questions.length ? Date.now() : value.completedAt } })
  const next = () => { const nextId = attempt.orders[attempt.orderMode].find(id => !answered.has(id) && id !== current.id); if (!nextId || attempt.answers.length >= test.questions.length) onFinish(); else onUpdate(value => ({ ...value, currentQuestionId: nextId })) }
  return <div className="app-shell"><Header title="" back={onBack} actions={<IconButton label="Порядок вопросов" onClick={() => setSettings(true)}>⚙</IconButton>} /><main className="page question-page"><div className="question-meta"><b>{index + 1}/{test.questions.length}</b><b>{pointsLabel(current.weight)}</b></div><QuestionView question={current} stored={stored} onSubmit={submit} onMarkCorrect={() => onUpdate(value => ({ ...value, answers: value.answers.map(answer => answer.questionId === current.id ? { ...answer, correct: true, manuallyCorrected: true } : answer) }))} />{stored && <button className="primary next-button" onClick={next}>Дальше</button>}</main>
    {settings && <OrderModal attempt={attempt} onClose={() => setSettings(false)} onApply={mode => { const nextId = attempt.orders[mode].find(id => !answered.has(id)) ?? attempt.currentQuestionId; onUpdate(value => ({ ...value, orderMode: mode, currentQuestionId: nextId })); setSettings(false) }} />}</div>
}
function OrderModal({ attempt, onClose, onApply }: { attempt: Attempt; onClose: () => void; onApply: (mode: OrderMode) => void }) { const [mode, setMode] = useState(attempt.orderMode); return <Modal title="Порядок вопросов" onClose={onClose} actions={<button className="primary" onClick={() => onApply(mode)}>Применить</button>}><RadioModes mode={mode} setMode={setMode} /></Modal> }

function QuestionView({ question, stored, preview, onSubmit, onMarkCorrect }: { question: Question; stored?: StoredAnswer; preview?: boolean; onSubmit?: (payload: string) => void; onMarkCorrect?: () => void }) {
  const [single, setSingle] = useState(''); const [multiple, setMultiple] = useState<string[]>([]); const [text, setText] = useState(''); const [left, setLeft] = useState(''); const [pairs, setPairs] = useState<string[]>([])
  const payload = question.type === 'multiple_choice' ? [...multiple].sort().join('\u001e') : question.type === 'matching' ? [...pairs].sort().join('\u001e') : question.type === 'text_input' ? text : single
  const checked = Boolean(stored || preview)
  return <section className="question-content"><p className="type-label">{typeTitles[question.type]}</p><h2>{plain(question.text)}</h2><div className="answers">
    {(question.type === 'single_choice' || question.type === 'single_choice_any') && question.options?.map(option => { const chosen = (stored?.payload ?? single) === option.id; const right = Boolean(checked && question.correctOptionIds?.includes(option.id)); const wrong = Boolean(stored) && chosen && !right; return <button disabled={checked} className={`answer-option ${chosen ? 'selected' : ''} ${right ? 'correct' : ''} ${wrong ? 'wrong' : ''}`} key={option.id} onClick={() => setSingle(option.id)}>{option.text}</button> })}
    {question.type === 'multiple_choice' && question.options?.map(option => { const values = stored?.payload.split('\u001e') ?? multiple; const chosen = values.includes(option.id); const right = checked && question.correctOptionIds?.includes(option.id); const wrong = Boolean(stored) && chosen && !right; return <label className={`answer-option ${chosen ? 'selected' : ''} ${right ? 'correct' : ''} ${wrong ? 'wrong' : ''}`} key={option.id}><input disabled={checked} type="checkbox" checked={chosen} onChange={() => setMultiple(current => current.includes(option.id) ? current.filter(id => id !== option.id) : [...current, option.id])} />{option.text}</label> })}
    {question.type === 'text_input' && <><input className={`text-answer ${stored ? stored.correct ? 'correct' : 'wrong' : ''}`} disabled={checked} value={stored?.payload ?? text} onChange={event => setText(event.target.value)} placeholder="Введите ответ" />{stored && !stored.correct && <div className="correct-box"><b>Правильные ответы</b>{question.acceptedAnswers?.map(answer => <div key={answer}>{answer}{onMarkCorrect && <button onClick={onMarkCorrect} title="Отметить введённый ответ верным">✓</button>}</div>)}</div>}</>}
    {question.type === 'matching' && <Matching question={question} disabled={checked} stored={stored?.payload} left={left} setLeft={setLeft} pairs={pairs} setPairs={setPairs} />}
  </div>{!preview && !stored && <button className="primary submit-inline" disabled={!payload} onClick={() => payload && onSubmit?.(payload)}>Ответить</button>}{stored && <p className={`result-line ${stored.correct ? 'success' : 'failure'}`}>{stored.correct ? 'Верно' : 'Неверно'}</p>}</section>
}

function Matching({ question, disabled, stored, left, setLeft, pairs, setPairs }: { question: Question; disabled: boolean; stored?: string; left: string; setLeft: (id: string) => void; pairs: string[]; setPairs: (pairs: string[]) => void }) {
  const active = stored ? stored.split('\u001e') : pairs
  const area = useRef<HTMLDivElement>(null)
  const swiped = useRef(false)
  const [drag, setDrag] = useState<{ leftId: string; startX: number; startY: number; x: number; y: number } | null>(null)
  const connect = (leftId: string, rightId: string) => {
    const key = `${leftId}::${rightId}`
    if (active.includes(key)) setPairs(active.filter(pair => pair !== key))
    else if (question.connectionMode === 'one_to_one') setPairs([...active.filter(pair => !pair.startsWith(`${leftId}::`) && !pair.endsWith(`::${rightId}`)), key])
    else setPairs([...active, key])
    setLeft('')
  }
  const chooseRight = (rightId: string) => { if (left) connect(left, rightId) }
  const finishDrag = (clientX: number, clientY: number) => {
    if (!drag) return
    const target = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-right-id]')
    if (target?.dataset.rightId) { swiped.current = true; connect(drag.leftId, target.dataset.rightId) }
    setDrag(null)
  }
  const rect = area.current?.getBoundingClientRect()
  return <div className={`matching ${drag ? 'is-dragging' : ''}`} ref={area}>
    <p className="matching-hint">Нажмите на пару или проведите пальцем слева направо</p>
    <div>{question.leftItems?.map(item => <button disabled={disabled} className={left === item.id ? 'selected' : ''} key={item.id}
      onClick={() => { if (swiped.current) { swiped.current = false; return } setLeft(item.id) }}
      onPointerDown={event => { if (disabled) return; swiped.current = false; event.currentTarget.setPointerCapture(event.pointerId); setLeft(item.id); setDrag({ leftId: item.id, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY }) }}
      onPointerMove={event => { if (drag?.leftId === item.id) setDrag(value => value ? { ...value, x: event.clientX, y: event.clientY } : null) }}
      onPointerUp={event => finishDrag(event.clientX, event.clientY)} onPointerCancel={() => setDrag(null)}>{item.text}<span className="match-port" /></button>)}</div>
    <div>{question.rightItems?.map(item => <button data-right-id={item.id} disabled={disabled} key={item.id} onClick={() => chooseRight(item.id)}><span className="match-port" />{item.text}<small>{active.some(pair => pair.endsWith(`::${item.id}`)) ? '●' : ''}</small></button>)}</div>
    {drag && rect && <svg className="drag-line" aria-hidden="true"><line x1={drag.startX - rect.left} y1={drag.startY - rect.top} x2={drag.x - rect.left} y2={drag.y - rect.top} /></svg>}
    {active.length > 0 && <ul>{active.map(pair => { const [l, r] = pair.split('::'); return <li key={pair}>{question.leftItems?.find(i => i.id === l)?.text} → {question.rightItems?.find(i => i.id === r)?.text}</li> })}</ul>}
  </div>
}

function Results({ test, attempt, onBack, onContinue }: { test: StoredTest; attempt: Attempt; onBack: () => void; onContinue: () => void }) {
  const [filter, setFilter] = useState<'all' | 'correct' | 'wrong'>('all'); const answers = attempt.answers.filter(answer => filter === 'all' || (filter === 'correct' ? answer.correct : !answer.correct)); const score = attempt.answers.reduce((sum, answer) => sum + (answer.correct ? answer.weight : 0), 0); const total = test.questions.reduce((sum, question) => sum + question.weight, 0)
  return <div className="app-shell"><Header title={`Попытка ${attempt.number}`} back={onBack} /><main className="page list-page"><section className="card result-summary"><strong>{Math.round(score / total * 100)}%</strong><span>{score} из {total} баллов · {attempt.answers.length}/{test.questions.length} вопросов</span></section>{!attempt.completedAt && <button className="primary full" onClick={onContinue}>Продолжить</button>}<div className="filters"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Все</button><button className={filter === 'correct' ? 'active' : ''} onClick={() => setFilter('correct')}>Верные</button><button className={filter === 'wrong' ? 'active' : ''} onClick={() => setFilter('wrong')}>Неверные</button></div>{answers.map(answer => { const question = test.questions.find(item => item.id === answer.questionId)!; return <article className={`card result-question ${answer.correct ? 'correct-border' : 'wrong-border'}`} key={answer.questionId}><b>{plain(question.text)}</b><span>{answer.correct ? 'Верно' : 'Неверно'} · {pointsLabel(answer.weight)}</span></article> })}</main></div>
}
function Modal({ title, children, onClose, actions }: { title: string; children: ReactNode; onClose: () => void; actions?: ReactNode }) { return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><div className="modal"><h2>{title}</h2>{children}<div className="modal-actions"><button className="secondary" onClick={onClose}>Отмена</button>{actions}</div></div></div> }
