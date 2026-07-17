<script>
    import { onMount, onDestroy, untrack } from 'svelte'
    import 'weather-icons/css/weather-icons.css'
    import WeatherAPI from '../api/weather-api.js'
    import { settings } from '../stores/settings-store.svelte.js'

    let { class: className = '' } = $props()

    let current = $state(null)
    let forecast = $state([])
    let loading = $state(false)
    let error = $state(null)
    let initialLoad = $state(true)
    let prevForecastMode = $state(settings.forecastMode)

    const weatherAPI = new WeatherAPI()

    function getWeatherIconClass(weatherCode, isDay = 1) {
        const isNight = isDay === 0

        // pick the day or night-alt variant of a glyph stem
        const dayNight = (stem) =>
            isNight ? `wi-night-alt-${stem}` : `wi-day-${stem}`

        if (weatherCode === 0) {
            return isNight ? 'wi-night-clear' : 'wi-day-sunny'
        }
        if ([1, 2].includes(weatherCode)) {
            return isNight ? 'wi-night-partly-cloudy' : 'wi-day-cloudy'
        }
        if (weatherCode === 3) return 'wi-cloudy'
        if ([45, 48].includes(weatherCode)) return 'wi-fog'
        // freezing drizzle / freezing rain -> sleet
        if ([56, 57, 66, 67].includes(weatherCode)) return dayNight('sleet')
        if ([51, 53, 55].includes(weatherCode)) return dayNight('sprinkle')
        if ([61, 63, 65].includes(weatherCode)) return dayNight('rain')
        if ([80, 81, 82].includes(weatherCode)) return dayNight('showers')
        if ([71, 73, 75, 77, 85, 86].includes(weatherCode)) {
            return dayNight('snow')
        }
        if (weatherCode === 95) return dayNight('thunderstorm')
        // thunderstorm with hail -> sleet-storm
        if ([96, 99].includes(weatherCode)) return dayNight('sleet-storm')

        return 'wi-cloud'
    }

    function handleVisibilityChange() {
        if (document.visibilityState === 'visible') {
            loadWeather()
        }
    }

    $effect(() => {
        const lat = settings.latitude
        const lon = settings.longitude
        const locationMode = settings.locationMode
        const tempUnit = settings.tempUnit
        const speedUnit = settings.speedUnit
        const timeFormat = settings.timeFormat
        const forecastMode = settings.forecastMode
        const weatherProvider = settings.weatherProvider
        const weatherCompanyApiKey = settings.weatherCompanyApiKey

        if (untrack(() => initialLoad)) {
            initialLoad = false
            prevForecastMode = forecastMode
            return
        }

        // Clear cache if forecast mode changed
        if (untrack(() => prevForecastMode) !== forecastMode) {
            prevForecastMode = forecastMode
            weatherAPI.clearCache()
        }

        refreshWeather()
    })

    async function getCurrentLocation() {
        return new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(new Error('geolocation not supported'))
                return
            }

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    resolve({
                        latitude:
                            Math.round(position.coords.latitude * 100) / 100,
                        longitude:
                            Math.round(position.coords.longitude * 100) / 100,
                    })
                },
                (err) => reject(err),
                {
                    enableHighAccuracy: false,
                    timeout: 10000,
                    maximumAge: 60000,
                }
            )
        })
    }

    export async function loadWeather() {
        loading = true
        let lat = settings.latitude
        let lon = settings.longitude

        if (settings.locationMode === 'auto') {
            try {
                const location = await getCurrentLocation()
                lat = location.latitude
                lon = location.longitude
            } catch (err) {
                console.error('failed to get location:', err)
                error = 'failed to get location'
                loading = false
                return
            }
        }

        if (lat === null || lon === null) {
            error = 'location not configured'
            loading = false
            return
        }

        const cached = weatherAPI.getCachedWeather(
            settings.timeFormat,
            lat,
            lon,
            settings.forecastMode,
            settings.weatherProvider
        )
        if (cached.data) {
            current = cached.data.current
            forecast = cached.data.forecast

            if (!cached.isStale) {
                error = null
                loading = false
                return
            }
        }

        try {
            error = null

            const data = await weatherAPI.getWeather(
                lat,
                lon,
                settings.tempUnit,
                settings.speedUnit,
                settings.timeFormat,
                settings.forecastMode,
                settings.weatherProvider,
                settings.weatherCompanyApiKey
            )

            current = data.current
            forecast = data.forecast
        } catch (err) {
            error = 'failed to load weather'
            console.error('weather load failed:', err)
        } finally {
            loading = false
        }
    }

    export function refreshWeather() {
        weatherAPI.clearCache()
        loadWeather()
    }

    onMount(() => {
        loadWeather()
        document.addEventListener('visibilitychange', handleVisibilityChange)
    })

    onDestroy(() => {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
    })
</script>

<div class="panel-wrapper {className}">
    <button class="widget-label" onclick={refreshWeather} disabled={loading}>
        {loading ? 'loading...' : 'weather'}
    </button>

    <div class="panel">
        {#if error}
            <div class="error">{error}</div>
        {:else if current}
            <div class="current-weather">
                <div class="current-text">
                    <div class="temp">{current.temperature_2m}°</div>
                    <div class="description">{current.description}</div>
                </div>
                <i
                    class="weather-icon wi {getWeatherIconClass(
                        current.weather_code,
                        current.is_day
                    )}"
                    aria-hidden="true"
                ></i>
            </div>
            <br />
            <div class="stats">
                <div class="col">
                    <div>
                        humi <span class="bright"
                            >{current.relative_humidity_2m}%</span
                        >
                    </div>
                    <div>
                        prec <span class="bright"
                            >{current.precipitation_probability}%</span
                        >
                    </div>
                </div>
                <div class="col">
                    <div>
                        wind <span class="bright"
                            >{current.wind_speed_10m} {settings.speedUnit}</span
                        >
                    </div>
                    <div>
                        feel <span class="bright"
                            >{current.apparent_temperature}°</span
                        >
                    </div>
                </div>
            </div>
            <br />
            <div class="forecast">
                <div class="col">
                    {#each forecast as forecast}
                        <div class="forecast-time">
                            {forecast.formattedTime}
                        </div>
                    {/each}
                </div>
                <div class="col">
                    {#each forecast as forecast}
                        {#if settings.forecastMode === 'daily'}
                            <div class="forecast-temp">
                                {forecast.temperatureMax}°
                                <span class="separator">/</span>
                                {forecast.temperatureMin}°
                            </div>
                        {:else}
                            <div class="forecast-temp">
                                {forecast.temperature}°
                            </div>
                        {/if}
                    {/each}
                </div>
                <div class="col">
                    {#each forecast as forecast}
                        <div class="forecast-weather">
                            {forecast.description}
                        </div>
                    {/each}
                </div>
            </div>
        {/if}
    </div>
</div>

<style>
    .panel-wrapper {
        flex-shrink: 0;
    }
    .panel-wrapper.expand {
        flex-grow: 1;
    }
    .panel {
        position: relative;
    }
    .current-weather {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 7.5rem;
        gap: 1rem;
        align-items: center;
    }
    .current-text {
        min-width: 0;
    }
    .weather-icon {
        width: 7.5rem;
        height: 5.75rem;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--txt-4);
        font-size: clamp(4.75rem, 34%, 6.75rem);
        font-weight: var(--font-weight-light);
        line-height: 1;
        opacity: 0.42;
        pointer-events: none;
        user-select: none;
        justify-self: end;
    }
    .temp {
        font-size: 2.45rem;
        font-weight: var(--font-weight-light);
        color: var(--txt-1);
        line-height: 3rem;
    }
    .description {
        font-size: 1.05rem;
        color: var(--txt-3);
        line-height: 1.35;
        overflow-wrap: anywhere;
    }
    .stats {
        display: flex;
        gap: 1.5rem;
    }
    .forecast {
        display: flex;
        gap: 1.5rem;
    }
    .forecast-time {
        text-align: end;
    }
    .forecast-temp {
        text-align: end;
        color: var(--txt-1);
    }
    .forecast-temp .separator {
        color: var(--txt-3);
    }
    .forecast-weather {
        color: var(--txt-3);
    }
</style>
