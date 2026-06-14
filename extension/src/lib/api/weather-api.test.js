import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import WeatherAPI from './weather-api.js'

const twcHourlyData = {
    validTimeLocal: [
        '2026-04-26T08:30:00+0530',
        '2026-04-26T09:30:00+0530',
        '2026-04-26T10:30:00+0530',
        '2026-04-26T11:30:00+0530',
        '2026-04-26T12:30:00+0530',
    ],
    temperature: [28, 29, 30, 31, 32],
    temperatureFeelsLike: [30, 31, 32, 33, 34],
    relativeHumidity: [54, 55, 56, 57, 58],
    precipChance: [0, 1, 2, 3, 4],
    windSpeed: [9, 10, 11, 12, 13],
    dayOrNight: ['D', 'D', 'D', 'D', 'D'],
    iconCode: [30, 30, 34, 30, 30],
    wxPhraseLong: [
        'Partly Cloudy',
        'Partly Cloudy',
        'Mostly Sunny',
        'Partly Cloudy',
        'Partly Cloudy',
    ],
}

describe('WeatherAPI Weather Company provider', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
        vi.useFakeTimers()
        const storage = new Map()
        vi.stubGlobal('localStorage', {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: (key) => storage.delete(key),
            clear: () => storage.clear(),
        })
        vi.setSystemTime(new Date('2026-04-26T03:00:00Z'))
        localStorage.clear()
    })

    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
    })

    test('normalizes hourly Weather Company data to the existing weather shape', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => twcHourlyData,
            }))
        )

        const api = new WeatherAPI()
        const data = await api.getWeather(
            12.97,
            77.59,
            'celsius',
            'kmh',
            '12hr',
            'hourly',
            'weather-company',
            'local-key'
        )

        expect(fetch).toHaveBeenCalledWith(
            expect.stringContaining('https://api.weather.com/v3/wx/forecast/hourly/2day?')
        )
        expect(data.current).toMatchObject({
            temperature_2m: '28',
            wind_speed_10m: '9',
            apparent_temperature: '30',
            relative_humidity_2m: 54,
            precipitation_probability: 0,
            description: 'partly cloudy',
        })
        expect(data.forecast[0]).toMatchObject({
            temperature: '31',
            description: 'partly cloudy',
        })
    })

    test('keeps provider-specific weather caches separate', () => {
        const api = new WeatherAPI()
        api._cacheWeather(twcHourlyData, 12.97, 77.59, 'weather-company')

        expect(
            api.getCachedWeather('12hr', 12.97, 77.59, 'hourly', 'open-meteo')
                .data
        ).toBe(null)
    })
})
