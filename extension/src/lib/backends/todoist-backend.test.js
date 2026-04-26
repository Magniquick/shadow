import { beforeEach, describe, expect, test, vi } from 'vitest'
import TodoistBackend from './todoist-backend.js'

const storedTodoistData = {
    items: [
        {
            id: 'task-1',
            content: 'cached task',
            checked: false,
            completed_at: null,
            due: null,
            project_id: 'project-1',
            labels: [],
            child_order: 1,
            is_deleted: false,
        },
    ],
    labels: [],
    projects: [{ id: 'project-1', name: 'Cached Project' }],
}

describe('TodoistBackend cache helpers', () => {
    beforeEach(() => {
        const storage = new Map()
        vi.stubGlobal('localStorage', {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: (key) => storage.delete(key),
            clear: () => storage.clear(),
        })
        localStorage.clear()
        vi.restoreAllMocks()
    })

    test('exposes locally cached task and project state before sync', () => {
        localStorage.setItem('todoist_data', JSON.stringify(storedTodoistData))
        localStorage.setItem('todoist_sync_token', 'cached-token')

        const backend = new TodoistBackend({ token: 'token' })

        expect(backend.hasLocalData()).toBe(true)
        expect(backend.getTasks()).toMatchObject([
            {
                id: 'task-1',
                content: 'cached task',
                project_name: 'Cached Project',
            },
        ])
        expect(backend.getAvailableProjects()).toEqual([
            { id: 'project-1', name: 'Cached Project' },
        ])
    })

    test('reports no local data when the cache is empty', () => {
        const backend = new TodoistBackend({ token: 'token' })

        expect(backend.hasLocalData()).toBe(false)
        expect(backend.getAvailableProjects()).toEqual([])
    })
})
