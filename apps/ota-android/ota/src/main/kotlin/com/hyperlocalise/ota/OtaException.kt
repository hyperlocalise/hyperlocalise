package com.hyperlocalise.ota

/** Why nothing could be served. The names match the JavaScript and iOS SDKs. */
public enum class OtaErrorCode(public val value: String) {
    /** The hash is unknown or revoked. */
    NOT_FOUND("not_found"),
    HTTP_ERROR("http_error"),
    NETWORK_ERROR("network_error"),
    TIMEOUT("timeout"),
    INVALID_MANIFEST("invalid_manifest"),
    INVALID_CONTENT("invalid_content"),
    UNSUPPORTED_FORMAT("unsupported_format"),
    UNKNOWN_LOCALE("unknown_locale"),
}

public class OtaException internal constructor(
    public val code: OtaErrorCode,
    message: String,
    /** The HTTP status, for [OtaErrorCode.HTTP_ERROR] and [OtaErrorCode.NOT_FOUND]. */
    public val status: Int? = null,
    public val url: String? = null,
    cause: Throwable? = null,
) : Exception(message, cause)
