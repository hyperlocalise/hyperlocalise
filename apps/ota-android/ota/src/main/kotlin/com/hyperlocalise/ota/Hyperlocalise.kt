package com.hyperlocalise.ota

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.StrictMode
import android.view.Menu
import java.io.File
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

public fun interface OtaChangeListener {
    public fun onChange(event: OtaChangeEvent)
}

/** Receives a result on the main thread. */
public fun interface OtaCallback<T> {
    public fun onResult(result: T)
}

/**
 * Shows the strings of a Hyperlocalise release instead of the ones bundled with the app.
 *
 * Call [init] in `Application.onCreate`, and [wrap] in `attachBaseContext` of the application and
 * of every activity. Strings the release does not have come from the app.
 */
public object Hyperlocalise {
    @Volatile
    private var session: OtaSession? = null
    private val listeners = CopyOnWriteArraySet<OtaChangeListener>()

    /**
     * Shows the saved release, and downloads a new one in the background. A new release shows on
     * screens that open after the download. Only the first call counts.
     */
    @JvmStatic
    @Synchronized
    public fun init(context: Context, config: OtaConfig) {
        if (session != null) return
        val application = context.applicationContext
        val started = OtaSession(application, config) { event -> listeners.forEach { it.onChange(event) } }
        session = started
        started.start(application.resources.configuration.locales[0])
        (application as? Application)?.registerActivityLifecycleCallbacks(ActivityTitles)
    }

    /** `override fun attachBaseContext(base: Context) = super.attachBaseContext(Hyperlocalise.wrap(base))` */
    @JvmStatic
    public fun wrap(context: Context): Context =
        if (context is OtaContextWrapper) context else OtaContextWrapper(context, ::stringsFor)

    /** Looks for a release now. The result is true when the strings changed. */
    @JvmStatic
    @JvmOverloads
    public fun refresh(callback: OtaCallback<Boolean>? = null) {
        requireSession().refresh(callback)
    }

    /** Runs [listener] on the main thread after a new release is downloaded. */
    @JvmStatic
    public fun addChangeListener(listener: OtaChangeListener) {
        listeners += listener
    }

    @JvmStatic
    public fun removeChangeListener(listener: OtaChangeListener) {
        listeners -= listener
    }

    /** The languages of the default distribution, for a language picker. Empty when unknown. */
    @JvmStatic
    public fun getLocales(callback: OtaCallback<List<String>>) {
        requireSession().getLocales(callback)
    }

    /**
     * The visitor's version, for your analytics. Null when Hyperlab gave no answer yet, or when
     * there is no experiment.
     */
    @JvmStatic
    public val experiment: OtaExperiment?
        get() = session?.experiment

    /** Asks for the version of another visitor, for example after sign-in. */
    @JvmStatic
    @JvmOverloads
    public fun setVisitor(
        targetingKey: String,
        attributes: Map<String, Any?> = emptyMap(),
        callback: OtaCallback<Boolean>? = null,
    ) {
        requireSession().setVisitor(targetingKey, attributes, callback)
    }

    /**
     * Sets the released titles on a menu made from [menuResource]. Android reads menu files without
     * asking the app for strings, so call this after inflating one.
     */
    @JvmStatic
    public fun translateMenu(context: Context, menuResource: Int, menu: Menu) {
        translateMenuItems(context, menuResource, menu)
    }

    private fun stringsFor(locale: Locale): AndroidStrings = session?.overlay?.get(locale) ?: AndroidStrings.EMPTY

    private fun requireSession() = checkNotNull(session) { "Call Hyperlocalise.init first" }
}

/** What [Hyperlocalise.init] starts: one background thread that downloads, and the strings in use. */
internal class OtaSession(
    private val context: Context,
    private val config: OtaConfig,
    transport: OtaTransport = UrlConnectionTransport(config.timeoutMs),
    private val onChange: (OtaChangeEvent) -> Unit,
) {
    private val mainThread = Handler(Looper.getMainLooper())
    private val background: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { task ->
        Thread(task, "hyperlocalise-ota").apply {
            isDaemon = true
            priority = Thread.MIN_PRIORITY
        }
    }
    private val report: (OtaException) -> Unit = { error ->
        config.onError?.let { mainThread.post { it.onError(error) } }
    }

    /** Kept until the strings of the new release are loaded too. */
    private var change: OtaChangeEvent? = null
    private val client = OtaClient(
        hash = config.hash,
        baseUrls = (listOf(config.baseUrl) + config.fallbackBaseUrls).map { it.trimEnd('/') },
        experimentConfig = config.experiment,
        environment = OtaEnvironment(
            transport = transport,
            storage = FileStorage(File(context.noBackupFilesDir, "hyperlocalise-ota")),
            pollIntervalMs = config.pollIntervalMs,
            now = System::currentTimeMillis,
            report = report,
        ),
        onChange = { change = it },
    )

    val overlay: StringOverlay = StringOverlay(client, report) { locale ->
        background.execute { if (isNetworkAllowed()) finishLoading { loadLocale(locale) } }
    }

    @Volatile
    var experiment: OtaExperiment? = null
        private set

    fun start(locale: Locale) {
        background.execute {
            experiment = client.savedExperiment()
            // Reads the disk before the first screen asks, and then downloads.
            overlay.get(locale)
        }
        background.scheduleWithFixedDelay(
            { update(force = true) },
            config.pollIntervalMs,
            config.pollIntervalMs,
            TimeUnit.MILLISECONDS,
        )
    }

    fun refresh(callback: OtaCallback<Boolean>?) = background.execute { answer(callback, update(force = true)) }

    fun setVisitor(targetingKey: String, attributes: Map<String, Any?>, callback: OtaCallback<Boolean>?) =
        background.execute {
            client.setVisitor(targetingKey, attributes)
            experiment = client.savedExperiment()
            if (!isNetworkAllowed()) overlay.restoreAll()
            answer(callback, update(force = false))
        }

    fun getLocales(callback: OtaCallback<List<String>>) = background.execute {
        val locales = try {
            client.getLocales()
        } catch (error: OtaException) {
            report(error)
            emptyList()
        }
        answer(callback, locales)
    }

    private fun update(force: Boolean): Boolean {
        if (!isNetworkAllowed()) return false
        return finishLoading {
            try {
                client.check(force)
                overlay.loadAll()
            } catch (error: OtaException) {
                report(error)
                if (error.code == OtaErrorCode.NOT_FOUND) overlay.clear()
            }
        }
    }

    private fun loadLocale(locale: Locale) = overlay.load(locale)

    /** Tells the app about a change that [load] found. True when there was one. */
    private fun finishLoading(load: () -> Unit): Boolean {
        load()
        experiment = client.getExperiment()
        val event = change ?: return false
        change = null
        mainThread.post { onChange(event) }
        return true
    }

    private fun <T> answer(callback: OtaCallback<T>?, result: T) {
        if (callback != null) mainThread.post { callback.onResult(result) }
    }

    private fun isNetworkAllowed(): Boolean {
        if (config.networkType == OtaNetworkType.ALL) return true
        val manager = context.getSystemService(ConnectivityManager::class.java) ?: return false
        val capabilities = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
        return when (config.networkType) {
            OtaNetworkType.ALL -> true
            OtaNetworkType.WIFI -> capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            OtaNetworkType.CELLULAR -> capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
        }
    }
}

/** Android reads an activity's `android:label` itself, so its released text is set afterwards. */
private object ActivityTitles : Application.ActivityLifecycleCallbacks {
    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        val resources = activity.resources as? OtaResources ?: return
        val label = try {
            activity.packageManager.getActivityInfo(activity.componentName, 0)
                .let { if (it.labelRes != 0) it.labelRes else it.applicationInfo.labelRes }
        } catch (_: PackageManager.NameNotFoundException) {
            return
        }
        if (label != 0) resources.releasedText(label)?.let(activity::setTitle)
    }

    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
    override fun onActivityDestroyed(activity: Activity) = Unit
}
