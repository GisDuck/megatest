import { openDB, type DBSchema } from 'idb'
import type { AppData, Attempt, ImportedTest, OrderMode, StoredTest } from './model'

const LEGACY_KEY = 'megatest-web-v1'
const DATA_KEY = 'app-data'
const initial: AppData = { tests: [], attempts: [], darkTheme: true }

interface MegatestDb extends DBSchema {
  state: {
    key: string
    value: AppData
  }
}

const database = openDB<MegatestDb>('megatest-web', 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('state')) db.createObjectStore('state')
  },
})

export async function loadData(): Promise<AppData> {
  const db = await database
  const stored = await db.get('state', DATA_KEY)
  if (stored?.tests && stored?.attempts) return stored

  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '') as AppData
    if (legacy?.tests && legacy?.attempts) {
      await db.put('state', legacy, DATA_KEY)
      localStorage.removeItem(LEGACY_KEY)
      return legacy
    }
  } catch {
    // Повреждённые данные старого формата не мешают запуску приложения.
  }
  await db.put('state', initial, DATA_KEY)
  return initial
}

export async function saveData(data: AppData): Promise<void> {
  const db = await database
  await db.put('state', data, DATA_KEY)
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

const uid = () => `${Date.now().toString(36)}-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`
const shuffle = <T,>(values: T[]) => {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function storeTest(test: ImportedTest): StoredTest {
  return { ...test, storageId: uid(), importedAt: Date.now() }
}

export function makeAttempt(test: StoredTest, attempts: Attempt[], mode: OrderMode): Attempt {
  const direct = test.questions.map(question => question.id)
  const history = attempts.flatMap(attempt => attempt.answers)
  const mastery = (questionId: string) => {
    const answers = history.filter(answer => answer.questionId === questionId)
    return answers.length === 0 || answers.every(answer => !answer.correct) ? 0 : answers.filter(answer => answer.correct).length / answers.length
  }
  const groups = new Map<number, typeof test.questions>()
  test.questions.forEach(question => groups.set(mastery(question.id), [...(groups.get(mastery(question.id)) ?? []), question]))
  const difficult = [...groups.entries()].sort(([a], [b]) => a - b).flatMap(([score, questions]) => {
    if (score === 0) return shuffle(questions)
    return [...questions].sort((a, b) => {
      const ah = history.filter(answer => answer.questionId === a.id); const bh = history.filter(answer => answer.questionId === b.id)
      const latestA = Math.max(0, ...ah.map(answer => answer.answeredAt)); const latestB = Math.max(0, ...bh.map(answer => answer.answeredAt))
      return ah.length - bh.length || latestA - latestB || a.id.localeCompare(b.id)
    })
  }).map(question => question.id)
  const orders = { direct, reverse: [...direct].reverse(), random: shuffle(direct), difficult }
  return {
    id: uid(), testId: test.storageId,
    number: Math.max(0, ...attempts.map(attempt => attempt.number)) + 1,
    startedAt: Date.now(), orderMode: mode, orders,
    currentQuestionId: orders[mode][0], answers: [],
  }
}
