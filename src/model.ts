export type QuestionType = 'single_choice' | 'single_choice_any' | 'multiple_choice' | 'text_input' | 'matching'
export type OrderMode = 'direct' | 'reverse' | 'random' | 'difficult'
export interface Option { id: string; text: string }
export interface MatchPair { leftId: string; rightId: string }
export interface Question { id: string; type: QuestionType; text: string; weight: number; options?: Option[]; correctOptionId?: string; correctOptionIds?: string[]; acceptedAnswers?: string[]; connectionMode?: 'one_to_one' | 'multiple'; leftItems?: Option[]; rightItems?: Option[]; correctPairs?: MatchPair[] }
export interface ImportedTest { schemaVersion: 1; title: string; description?: string; questions: Question[] }
export interface StoredTest extends ImportedTest { storageId: string; importedAt: number }
export interface StoredAnswer { questionId: string; payload: string; correct: boolean; manuallyCorrected?: boolean; answeredAt: number; weight: number }
export interface Attempt { id: string; testId: string; number: number; startedAt: number; completedAt?: number; orderMode: OrderMode; orders: Record<OrderMode, string[]>; currentQuestionId: string; answers: StoredAnswer[] }
export interface AppData { tests: StoredTest[]; attempts: Attempt[]; darkTheme: boolean }

const questionTypes = new Set<QuestionType>(['single_choice', 'single_choice_any', 'multiple_choice', 'text_input', 'matching'])
const stringValue = (value: unknown) => typeof value === 'string' ? value.trim() : ''

function parseOptions(value: unknown, path: string, errors: string[], minimum = 1): Option[] {
  if (!Array.isArray(value) || value.length < minimum) { errors.push(`${path}: требуется не менее ${minimum} элементов`); return [] }
  const ids = new Set<string>()
  return value.flatMap((raw, index) => {
    const item = raw as Partial<Option> | null
    const id = stringValue(item?.id); const text = stringValue(item?.text)
    if (!id || !text) { errors.push(`${path}[${index}]: нужны непустые id и text`); return [] }
    if (ids.has(id)) { errors.push(`${path}[${index}]: повторяющийся id '${id}'`); return [] }
    ids.add(id); return [{ id, text }]
  })
}

function stringArray(value: unknown, path: string, errors: string[]): string[] {
  if (!Array.isArray(value)) { errors.push(`${path}: ожидался массив`); return [] }
  const result: string[] = []
  value.forEach((raw, index) => { const text = stringValue(raw); if (!text) errors.push(`${path}[${index}]: пустое значение`); else if (result.includes(text)) errors.push(`${path}[${index}]: повтор '${text}'`); else result.push(text) })
  return result
}

export function parseTest(source: string): { test?: ImportedTest; errors: string[] } {
  let raw: Record<string, unknown>
  try { raw = JSON.parse(source) } catch (error) { return { errors: [`Файл не является корректным JSON: ${(error as Error).message}`] } }
  const errors: string[] = []
  if (raw.schemaVersion !== 1) errors.push('schemaVersion: поддерживается только значение 1')
  const title = stringValue(raw.title)
  if (!title) errors.push('title: название теста не может быть пустым')
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) { errors.push('questions: добавьте хотя бы один вопрос'); return { errors } }
  const ids = new Set<string>(); const questions: Question[] = []
  raw.questions.forEach((entry, index) => {
    const before = errors.length; const item = entry as Record<string, unknown>; const path = `Вопрос ${index + 1}`
    const id = stringValue(item?.id); const text = stringValue(item?.text); const type = stringValue(item?.type) as QuestionType; const weight = Number(item?.weight)
    if (!id) errors.push(`${path}.id: значение обязательно`); else if (ids.has(id)) errors.push(`${path}: повторяющийся id '${id}'`)
    if (!questionTypes.has(type)) errors.push(`${path}.type: неизвестный тип '${type}'`)
    if (!text) errors.push(`${path}.text: текст не может быть пустым`)
    if (!Number.isFinite(weight) || weight <= 0) errors.push(`${path}.weight: вес должен быть больше нуля`)
    const question: Question = { id, text, type, weight }
    if (type === 'single_choice' || type === 'single_choice_any' || type === 'multiple_choice') {
      question.options = parseOptions(item.options, `${path}.options`, errors, 2)
      question.correctOptionIds = type === 'single_choice' ? [stringValue(item.correctOptionId)].filter(Boolean) : stringArray(item.correctOptionIds, `${path}.correctOptionIds`, errors)
      if (!question.correctOptionIds.length) errors.push(`${path}: нужен хотя бы один правильный вариант`)
      const optionIds = new Set(question.options.map(option => option.id)); question.correctOptionIds.forEach(correct => { if (!optionIds.has(correct)) errors.push(`${path}: правильный вариант '${correct}' отсутствует в options`) })
    } else if (type === 'text_input') {
      question.acceptedAnswers = stringArray(item.acceptedAnswers, `${path}.acceptedAnswers`, errors)
      if (!question.acceptedAnswers.length) errors.push(`${path}.acceptedAnswers: нужен хотя бы один ответ`)
    } else if (type === 'matching') {
      const mode = stringValue(item.connectionMode); if (mode !== 'one_to_one' && mode !== 'multiple') errors.push(`${path}.connectionMode: используйте one_to_one или multiple`)
      question.connectionMode = mode as Question['connectionMode']; question.leftItems = parseOptions(item.leftItems, `${path}.leftItems`, errors); question.rightItems = parseOptions(item.rightItems, `${path}.rightItems`, errors)
      if (!Array.isArray(item.correctPairs)) errors.push(`${path}.correctPairs: ожидался массив`)
      question.correctPairs = Array.isArray(item.correctPairs) ? item.correctPairs.flatMap((pair, pairIndex) => { const p = pair as Partial<MatchPair>; const leftId = stringValue(p?.leftId); const rightId = stringValue(p?.rightId); if (!leftId || !rightId) { errors.push(`${path}.correctPairs[${pairIndex}]: нужны leftId и rightId`); return [] } return [{ leftId, rightId }] }) : []
      if (!question.correctPairs.length) errors.push(`${path}.correctPairs: нужна хотя бы одна связь`)
      const leftIds = new Set(question.leftItems.map(option => option.id)); const rightIds = new Set(question.rightItems.map(option => option.id)); const pairKeys = new Set<string>()
      question.correctPairs.forEach(pair => { const key = `${pair.leftId}::${pair.rightId}`; if (!leftIds.has(pair.leftId)) errors.push(`${path}.correctPairs: leftId '${pair.leftId}' не найден`); if (!rightIds.has(pair.rightId)) errors.push(`${path}.correctPairs: rightId '${pair.rightId}' не найден`); if (pairKeys.has(key)) errors.push(`${path}.correctPairs: повторяющаяся связь`); pairKeys.add(key) })
      if (mode === 'one_to_one') { const usedLeft = new Set<string>(); const usedRight = new Set<string>(); question.correctPairs.forEach(pair => { if (usedLeft.has(pair.leftId) || usedRight.has(pair.rightId)) errors.push(`${path}.correctPairs: режим one_to_one не допускает повторных связей`); usedLeft.add(pair.leftId); usedRight.add(pair.rightId) }) }
    }
    if (errors.length === before) { ids.add(id); questions.push(question) }
  })
  return errors.length ? { errors } : { test: { schemaVersion: 1, title, description: stringValue(raw.description), questions }, errors }
}

export const orderTitles: Record<OrderMode, string> = { direct: 'Прямой', reverse: 'Обратный', random: 'Случайный', difficult: 'Сначала сложные' }
export const typeTitles: Record<QuestionType, string> = { single_choice: 'Один вариант', single_choice_any: 'Один из нескольких правильных', multiple_choice: 'Несколько вариантов', text_input: 'Текстовый ответ', matching: 'Сопоставление' }
export const pointsLabel = (weight: number) => {
  const value = Number.isInteger(weight) ? `${weight}` : weight.toFixed(1).replace('.', ',')
  if (!Number.isInteger(weight)) return `${value} балла`
  const number = Math.trunc(weight)
  const word = number % 100 >= 11 && number % 100 <= 14 ? 'баллов' : number % 10 === 1 ? 'балл' : number % 10 >= 2 && number % 10 <= 4 ? 'балла' : 'баллов'
  return `${value} ${word}`
}

export function checkAnswer(question: Question, payload: string): boolean {
  if (question.type === 'single_choice' || question.type === 'single_choice_any') return (question.correctOptionIds ?? []).includes(payload)
  if (question.type === 'multiple_choice') return JSON.stringify((payload ? payload.split('\u001e') : []).sort()) === JSON.stringify([...(question.correctOptionIds ?? [])].sort())
  if (question.type === 'text_input') return (question.acceptedAnswers ?? []).some(answer => answer.trim().toLocaleLowerCase() === payload.trim().toLocaleLowerCase())
  return JSON.stringify((payload ? payload.split('\u001e') : []).sort()) === JSON.stringify((question.correctPairs ?? []).map(pair => `${pair.leftId}::${pair.rightId}`).sort())
}
