package com.werk.core.network

/** A typed API error. Branch on [code] (the openapi ErrorCode enum), never on the message. */
class ApiException(val httpStatus: Int, val code: String, message: String) : Exception(message)
