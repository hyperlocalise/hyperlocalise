package com.hyperlocalise.ota

import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL

internal class OtaRequest(
    val url: String,
    /** Sent as a JSON `POST` when set. */
    val body: String? = null,
    val headers: Map<String, String> = emptyMap(),
)

internal class OtaResponse(val status: Int, val body: String)

/** Sends one request. Throws [IOException] when there is no answer. */
internal fun interface OtaTransport {
    fun send(request: OtaRequest): OtaResponse
}

internal class UrlConnectionTransport(private val timeoutMs: Int) : OtaTransport {
    override fun send(request: OtaRequest): OtaResponse {
        val connection = URL(request.url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            request.headers.forEach(connection::setRequestProperty)
            if (request.body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(request.body.toByteArray()) }
            }
            val status = connection.responseCode
            val stream = if (status < HttpURLConnection.HTTP_BAD_REQUEST) connection.inputStream else null
            return OtaResponse(status, stream?.use { it.readBytes().decodeToString() }.orEmpty())
        } finally {
            connection.disconnect()
        }
    }
}

/** The first answer. The next URL is tried after a network error, a timeout or a 5xx. */
internal fun OtaTransport.requestFirst(requests: List<OtaRequest>): String {
    var last: OtaException? = null
    for (request in requests) {
        try {
            return requestOnce(request)
        } catch (error: OtaException) {
            val isRetryable = error.code != OtaErrorCode.HTTP_ERROR || (error.status ?: 0) >= 500
            if (!isRetryable) throw error
            last = error
        }
    }
    throw last ?: OtaException(OtaErrorCode.NETWORK_ERROR, "No OTA base URL configured")
}

private fun OtaTransport.requestOnce(request: OtaRequest): String {
    val url = request.url
    val response = try {
        send(request)
    } catch (error: SocketTimeoutException) {
        throw OtaException(OtaErrorCode.TIMEOUT, "OTA request timed out", url = url, cause = error)
    } catch (error: IOException) {
        throw OtaException(OtaErrorCode.NETWORK_ERROR, "Could not reach $url", url = url, cause = error)
    }
    if (response.status !in 200..299) {
        throw OtaException(
            OtaErrorCode.HTTP_ERROR,
            "OTA request failed with ${response.status}",
            status = response.status,
            url = url,
        )
    }
    return response.body
}
