import descriptions from '../../assets/descriptions.json'

/**
 * Weather API client with provider normalization and local caching.
 */
class WeatherAPI {
    constructor() {
        this.baseUrl = 'https://api.open-meteo.com/v1/forecast'
        this.weatherCompanyBaseUrl =
            'https://api.weather.com/v3/wx/forecast/hourly/2day'
        this.cacheKey = 'weather_data'
        this.cacheExpiry = 15 * 60 * 1000
    }

    /**
     * Get weather data from API and cache it
     */
    async getWeather(
        latitude,
        longitude,
        tempUnit,
        speedUnit,
        timeFormat = '12hr',
        forecastMode = 'hourly',
        provider = 'open-meteo',
        weatherCompanyApiKey = ''
    ) {
        const rawData = await this._fetchWeatherData(
            latitude,
            longitude,
            tempUnit,
            speedUnit,
            forecastMode,
            provider,
            weatherCompanyApiKey
        )
        this._cacheWeather(rawData, latitude, longitude, provider)

        return this._processWeatherData(rawData, timeFormat, forecastMode)
    }

    /**
     * Get cached weather data with staleness info
     */
    getCachedWeather(
        timeFormat = '12hr',
        latitude = null,
        longitude = null,
        forecastMode = 'hourly',
        provider = 'open-meteo'
    ) {
        const cached = this._getCachedData(latitude, longitude, provider)

        if (!cached.data) {
            return { data: null, isStale: false }
        }

        const processedData = this._processWeatherData(
            cached.data,
            timeFormat,
            forecastMode
        )

        return {
            data: processedData,
            isStale: cached.isStale,
        }
    }

    /**
     * Get cached data with expiration status
     */
    _getCachedData(latitude = null, longitude = null, provider = 'open-meteo') {
        try {
            const cached = localStorage.getItem(this.cacheKey)
            if (!cached) return { data: null, isStale: false }

            const {
                data,
                timestamp,
                latitude: cachedLat,
                longitude: cachedLon,
                provider: cachedProvider = 'open-meteo',
            } = JSON.parse(cached)

            if (cachedProvider !== provider) {
                this.clearCache()
                return { data: null, isStale: false }
            }

            // Check if coordinates have changed significantly
            if (
                latitude != null &&
                longitude != null &&
                cachedLat != null &&
                cachedLon != null &&
                this._coordinatesChanged(
                    cachedLat,
                    cachedLon,
                    latitude,
                    longitude
                )
            ) {
                this.clearCache()
                return { data: null, isStale: false }
            }

            const isStale = Date.now() - timestamp >= this.cacheExpiry
            return { data, isStale }
        } catch (error) {
            console.error('failed to get cached weather data:', error)
            localStorage.removeItem(this.cacheKey)
            return { data: null, isStale: false }
        }
    }

    /**
     * Clear the weather cache
     */
    clearCache() {
        localStorage.removeItem(this.cacheKey)
    }

    /**
     * Check if coordinates have changed significantly (more than ~0.5 degrees / ~30 miles)
     */
    _coordinatesChanged(oldLat, oldLon, newLat, newLon) {
        const threshold = 0.1
        return (
            Math.abs(oldLat - newLat) > threshold ||
            Math.abs(oldLon - newLon) > threshold
        )
    }

    /**
     * Private method to fetch raw weather data from API
     */
    async _fetchWeatherData(
        latitude,
        longitude,
        tempUnit,
        speedUnit,
        forecastMode = 'hourly',
        provider = 'open-meteo',
        weatherCompanyApiKey = ''
    ) {
        if (provider === 'weather-company') {
            if (!weatherCompanyApiKey) {
                throw new Error('Weather Company API key is not configured')
            }
            return this._fetchWeatherCompanyData(
                latitude,
                longitude,
                tempUnit,
                speedUnit,
                weatherCompanyApiKey
            )
        }

        const baseParams = {
            latitude: latitude.toString(),
            longitude: longitude.toString(),
            current:
                'temperature_2m,weather_code,relative_humidity_2m,precipitation_probability,wind_speed_10m,apparent_temperature,is_day',
            timezone: 'auto',
            temperature_unit: tempUnit,
            wind_speed_unit: speedUnit,
        }

        if (forecastMode === 'daily') {
            baseParams.daily =
                'weather_code,temperature_2m_max,temperature_2m_min'
            baseParams.forecast_days = '7'
        } else {
            baseParams.hourly = 'temperature_2m,weather_code,is_day'
            baseParams.forecast_hours = '24'
        }

        const params = new URLSearchParams(baseParams)

        const response = await fetch(`${this.baseUrl}?${params}`)
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText}`)
        }
        const data = await response.json()
        return data
    }

    async _fetchWeatherCompanyData(
        latitude,
        longitude,
        tempUnit,
        speedUnit,
        weatherCompanyApiKey
    ) {
        const params = new URLSearchParams({
            geocode: `${latitude},${longitude}`,
            format: 'json',
            units: this._getWeatherCompanyUnits(tempUnit, speedUnit),
            language: 'en-US',
            apiKey: weatherCompanyApiKey,
        })

        const response = await fetch(`${this.weatherCompanyBaseUrl}?${params}`)
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText}`)
        }
        const data = await response.json()
        return this._normalizeWeatherCompanyData(data)
    }

    _getWeatherCompanyUnits(tempUnit, speedUnit) {
        if (tempUnit === 'fahrenheit' || speedUnit === 'mph') return 'e'
        return 'm'
    }

    _normalizeWeatherCompanyData(data) {
        const nowIndex = this._findCurrentWeatherCompanyIndex(data)

        return {
            current: {
                time: data.validTimeLocal?.[nowIndex],
                temperature_2m: data.temperature?.[nowIndex],
                weather_code: this._weatherCompanyIconToWeatherCode(
                    data.iconCode?.[nowIndex]
                ),
                relative_humidity_2m: data.relativeHumidity?.[nowIndex],
                precipitation_probability: data.precipChance?.[nowIndex] ?? 0,
                wind_speed_10m: data.windSpeed?.[nowIndex],
                apparent_temperature:
                    data.temperatureFeelsLike?.[nowIndex] ??
                    data.temperature?.[nowIndex],
                is_day: data.dayOrNight?.[nowIndex] === 'N' ? 0 : 1,
                description: data.wxPhraseLong?.[nowIndex]?.toLowerCase(),
            },
            hourly: {
                time: data.validTimeLocal || [],
                temperature_2m: data.temperature || [],
                weather_code: (data.iconCode || []).map((code) =>
                    this._weatherCompanyIconToWeatherCode(code)
                ),
                is_day: (data.dayOrNight || []).map((value) =>
                    value === 'N' ? 0 : 1
                ),
                description: (data.wxPhraseLong || []).map((value) =>
                    value?.toLowerCase()
                ),
            },
            daily: this._buildDailyFromWeatherCompanyData(data),
        }
    }

    _findCurrentWeatherCompanyIndex(data) {
        const times = data.validTimeLocal || []
        const now = Date.now()

        for (let i = 0; i < times.length; i++) {
            if (new Date(times[i]).getTime() >= now) return i
        }

        return 0
    }

    _buildDailyFromWeatherCompanyData(data) {
        const days = new Map()

        ;(data.validTimeLocal || []).forEach((time, index) => {
            const key = time.slice(0, 10)
            const entry = days.get(key) || {
                time: key,
                temperatures: [],
                weatherCodes: [],
                descriptions: [],
            }

            const temp = data.temperature?.[index]
            if (typeof temp === 'number') entry.temperatures.push(temp)
            entry.weatherCodes.push(
                this._weatherCompanyIconToWeatherCode(data.iconCode?.[index])
            )
            entry.descriptions.push(data.wxPhraseLong?.[index]?.toLowerCase())
            days.set(key, entry)
        })

        return {
            time: [...days.values()].map((day) => day.time),
            temperature_2m_max: [...days.values()].map((day) =>
                Math.max(...day.temperatures)
            ),
            temperature_2m_min: [...days.values()].map((day) =>
                Math.min(...day.temperatures)
            ),
            weather_code: [...days.values()].map(
                (day) => day.weatherCodes[Math.floor(day.weatherCodes.length / 2)]
            ),
            description: [...days.values()].map(
                (day) =>
                    day.descriptions.find(Boolean) ||
                    this._getWeatherDescription(day.weatherCodes[0], true)
            ),
        }
    }

    _processWeatherData(rawData, timeFormat, forecastMode) {
        const forecast =
            forecastMode === 'daily'
                ? this._processDailyForecast(rawData.daily, timeFormat)
                : this._processHourlyForecast(
                      rawData.hourly,
                      rawData.current.time,
                      timeFormat
                  )

        return {
            current: this._processCurrentWeather(rawData.current),
            forecast,
        }
    }

    /**
     * Process current weather data with descriptions
     */
    _processCurrentWeather(currentData) {
        return {
            ...currentData,
            temperature_2m: this._roundWeatherValue(currentData.temperature_2m),
            wind_speed_10m: this._roundWeatherValue(
                currentData.wind_speed_10m
            ),
            apparent_temperature: this._roundWeatherValue(
                currentData.apparent_temperature
            ),
            description:
                currentData.description ||
                this._getWeatherDescription(
                    currentData.weather_code,
                    currentData.is_day === 1
                ),
        }
    }

    /**
     * Process hourly forecast to get every 3rd hour starting 3 hours from current hour
     */
    _processHourlyForecast(hourlyData, currentTime, timeFormat = '12hr') {
        const forecasts = []

        // Find the current or next hour in the forecast
        let currentIndex = 0
        for (let i = 0; i < hourlyData.time.length; i++) {
            const forecastTime = new Date(hourlyData.time[i])
            const now = new Date(currentTime)
            if (forecastTime >= now) {
                currentIndex = i
                break
            }
        }

        // Get forecasts every 3 hours starting from 3 hours after current, up to 5 forecasts
        for (
            let i = 0;
            i < 5 && currentIndex + (i + 1) * 3 < hourlyData.time.length;
            i++
        ) {
            const index = currentIndex + (i + 1) * 3
            forecasts.push({
                time: hourlyData.time[index],
                temperature: this._roundWeatherValue(
                    hourlyData.temperature_2m[index]
                ),
                weatherCode: hourlyData.weather_code[index],
                description:
                    hourlyData.description?.[index] ||
                    this._getWeatherDescription(
                        hourlyData.weather_code[index],
                        hourlyData.is_day[index] === 1
                    ),
                formattedTime: this._formatTime(
                    hourlyData.time[index],
                    timeFormat
                ),
            })
        }

        return forecasts
    }

    /**
     * Process daily forecast to get next 5 days
     */
    _processDailyForecast(dailyData, timeFormat = '12hr') {
        const forecasts = []

        // Get forecasts for the next 5 days (skip today, get days 1-5)
        for (let i = 1; i <= 5 && i < dailyData.time.length; i++) {
            forecasts.push({
                time: dailyData.time[i],
                temperatureMax: this._roundWeatherValue(
                    dailyData.temperature_2m_max[i]
                ),
                temperatureMin: this._roundWeatherValue(
                    dailyData.temperature_2m_min[i]
                ),
                weatherCode: dailyData.weather_code[i],
                description:
                    dailyData.description?.[i] ||
                    this._getWeatherDescription(dailyData.weather_code[i], true),
                formattedTime: this._formatDate(dailyData.time[i]),
            })
        }

        return forecasts
    }

    /**
     * Get weather description from code
     */
    _getWeatherDescription(weatherCode, isDay = true) {
        const timeOfDay = isDay ? 'day' : 'night'
        return (
            descriptions[weatherCode]?.[
                timeOfDay
            ]?.description?.toLowerCase() || 'unknown'
        )
    }

    /**
     * Format time to display (e.g., "12pm" for 12hr, "12:00" for 24hr)
     */
    _formatTime(timeString, timeFormat = '12hr') {
        const date = new Date(timeString)

        if (timeFormat === '12hr') {
            return date
                .toLocaleTimeString('en-US', {
                    hour: 'numeric',
                    hour12: true,
                })
                .toLowerCase()
        } else {
            return date.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                hour12: false,
            })
        }
    }

    /**
     * Format date to display day name (e.g., "Mon", "Tue")
     */
    _formatDate(dateString) {
        const date = new Date(dateString + 'T00:00:00')
        return date
            .toLocaleDateString('en-US', { weekday: 'short' })
            .toLowerCase()
    }

    _roundWeatherValue(value) {
        return Number(value ?? 0).toFixed(0)
    }

    _weatherCompanyIconToWeatherCode(iconCode) {
        const iconMap = {
            0: 95,
            1: 95,
            2: 95,
            3: 95,
            4: 95,
            5: 67,
            6: 67,
            7: 67,
            8: 61,
            9: 51,
            10: 66,
            11: 61,
            12: 63,
            13: 85,
            14: 71,
            15: 75,
            16: 73,
            17: 96,
            18: 65,
            19: 45,
            20: 45,
            21: 45,
            22: 45,
            23: 3,
            24: 3,
            25: 48,
            26: 3,
            27: 2,
            28: 2,
            29: 2,
            30: 2,
            31: 0,
            32: 0,
            33: 1,
            34: 1,
            35: 61,
            36: 0,
            37: 95,
            38: 95,
            39: 80,
            40: 81,
            41: 85,
            42: 73,
            43: 75,
            44: 3,
            45: 80,
            46: 85,
            47: 95,
        }

        return iconMap[iconCode] ?? 3
    }

    /**
     * Cache weather data with timestamp and coordinates
     */
    _cacheWeather(data, latitude, longitude, provider = 'open-meteo') {
        const cacheData = {
            data,
            timestamp: Date.now(),
            latitude,
            longitude,
            provider,
        }
        localStorage.setItem(this.cacheKey, JSON.stringify(cacheData))
    }
}

export default WeatherAPI
