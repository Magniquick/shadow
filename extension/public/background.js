const NATIVE_HOST = 'dev.shadow.local_integration'
const activeDownloads = new Set()

let nativePort = null
let downloadUpdateInterval = null

const DOWNLOAD_SETTINGS = {
    downloads: {
        enabled: true,
        addToRecentDocuments: true,
        saveOriginUrl: false,
        inhibitSuspend: false,
    },
}

function connectNativeHost() {
    if (nativePort) return nativePort

    try {
        nativePort = chrome.runtime.connectNative(NATIVE_HOST)
    } catch (error) {
        console.warn('failed to connect native host:', error)
        nativePort = null
        return null
    }

    nativePort.onMessage.addListener(handleNativeMessage)
    nativePort.onDisconnect.addListener(() => {
        if (chrome.runtime.lastError) {
            console.warn('native host disconnected:', chrome.runtime.lastError.message)
        }
        nativePort = null
    })

    sendNativeMessage({
        subsystem: 'settings',
        event: 'setEnvironment',
        browserName: 'brave',
    })
    sendNativeMessage({
        subsystem: 'settings',
        event: 'changed',
        ...DOWNLOAD_SETTINGS,
    })
    sendNativeMessage({ subsystem: 'theme', event: 'get' })

    return nativePort
}

function sendNativeMessage(message) {
    const port = connectNativeHost()
    if (!port) return false

    try {
        port.postMessage(message)
        return true
    } catch (error) {
        console.warn('failed to send native message:', error)
        nativePort = null
        return false
    }
}

function handleNativeMessage(message) {
    const { subsystem, action, payload } = message

    if (subsystem === 'theme' && action === 'changed') {
        const colors = payload?.colors
        if (!colors) return

        chrome.storage.local.set({ nativeThemeColors: colors })
        try {
            chrome.runtime.sendMessage(message, () => {
                void chrome.runtime.lastError
            })
        } catch (error) {
            console.warn('failed to broadcast native theme:', error)
        }
        return
    }

    if (subsystem !== 'downloads') {
        if (subsystem === 'debug') {
            console.debug('native host:', payload?.message || message)
        }
        return
    }

    if (action === 'cancel') {
        chrome.downloads.cancel(payload.downloadId)
    } else if (action === 'suspend') {
        chrome.downloads.pause(payload.downloadId)
    } else if (action === 'resume') {
        chrome.downloads.resume(payload.downloadId)
    } else if (action === 'createAll') {
        sendDownloads()
    }
}

function startSendingDownloadUpdates() {
    if (!downloadUpdateInterval) {
        downloadUpdateInterval = setInterval(sendDownloadUpdates, 1000)
    }
}

function stopSendingDownloadUpdates() {
    if (!downloadUpdateInterval) return
    clearInterval(downloadUpdateInterval)
    downloadUpdateInterval = null
}

function sendDownloadUpdates() {
    chrome.downloads.search({ state: 'in_progress', paused: false }, (results) => {
        if (!results.length) {
            stopSendingDownloadUpdates()
            return
        }

        results.forEach((download) => {
            if (!activeDownloads.has(download.id)) return

            sendNativeMessage({
                subsystem: 'downloads',
                event: 'update',
                download: {
                    id: download.id,
                    bytesReceived: download.bytesReceived,
                    estimatedEndTime: download.estimatedEndTime,
                    totalBytes: download.totalBytes,
                },
            })
        })
    })
}

function createDownload(download) {
    if (download.state === 'complete' || download.state === 'interrupted') return

    activeDownloads.add(download.id)
    startSendingDownloadUpdates()
    sendNativeMessage({ subsystem: 'downloads', event: 'created', download })
}

function sendDownloads() {
    chrome.downloads.search({ state: 'in_progress' }, (results) => {
        results.forEach(createDownload)
    })
}

function onDownloadChanged(delta) {
    if (!activeDownloads.has(delta.id)) return

    if (
        delta.state?.previous === 'interrupted' &&
        delta.state?.current === 'in_progress'
    ) {
        chrome.downloads.search({ id: delta.id }, (downloads) => {
            if (downloads[0]) createDownload(downloads[0])
        })
        return
    }

    if (delta.paused?.previous && !delta.paused?.current) {
        startSendingDownloadUpdates()
    }

    const download = { id: delta.id }
    Object.keys(delta).forEach((key) => {
        download[key] = delta[key].current
    })

    sendNativeMessage({ subsystem: 'downloads', event: 'update', download })
}

chrome.downloads.onCreated.addListener(createDownload)
chrome.downloads.onChanged.addListener(onDownloadChanged)

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.subsystem !== 'theme' || message?.action !== 'get') {
        return false
    }

    chrome.storage.local.get('nativeThemeColors', (items) => {
        sendNativeMessage({ subsystem: 'theme', event: 'get' })
        sendResponse({ colors: items.nativeThemeColors || null })
    })
    return true
})

connectNativeHost()
