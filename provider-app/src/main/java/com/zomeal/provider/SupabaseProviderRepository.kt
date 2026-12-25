package com.zomeal.provider

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

data class AuthResult(val success: Boolean, val message: String? = null)

class SupabaseProviderRepository(context: Context) {
    private val developmentPhones = setOf("9999999999", "7000000001", "7000000002", "7000000003", "7000000004", "7000000005")
    private val appContext = context.applicationContext
    private val prefs = context.getSharedPreferences("zomeal_provider_session", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey = BuildConfig.SUPABASE_ANON_KEY

    val isConfigured: Boolean get() = baseUrl.startsWith("https://") && anonKey.isNotBlank()
    val isAuthenticated: Boolean get() = !prefs.getBoolean("signed_out", false) && !prefs.getString("access_token", null).isNullOrBlank()

    val developmentAuthEnabled: Boolean get() = BuildConfig.DEVELOPMENT_AUTH

    val voiceConfigured: Boolean get() = runCatching {
        val u = java.net.URI(BuildConfig.KITCHEN_VOICE_URL)
        u.scheme == "https" && !u.host.isNullOrBlank() && u.rawUserInfo == null && u.rawQuery == null && u.rawFragment == null
    }.getOrDefault(false)

    /** Sends only after explicit review consent. No retries and no bookkeeping writes. */
    fun voiceDraft(pcm: ByteArray, language: String, mode: String, callback: (JSONObject?, String?) -> Unit) {
        if (!voiceConfigured || !isAuthenticated) { callback(null, "Voice pilot is not configured, or your session has expired."); return }
        val token = prefs.getString("access_token", null).orEmpty()
        Thread {
            var connection: HttpURLConnection? = null
            var result: JSONObject? = null
            var problem: String? = null
            try {
                connection = (URL(BuildConfig.KITCHEN_VOICE_URL.trimEnd('/') + "/v1/draft").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; instanceFollowRedirects = false
                    connectTimeout = 15000; readTimeout = 145000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }
                val body = JSONObject().put("language", language).put("mode", mode)
                    .put("audio", android.util.Base64.encodeToString(pcm, android.util.Base64.NO_WRAP)).toString().toByteArray()
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val text = stream?.bufferedReader()?.use { reader ->
                    val chars = CharArray(65537); var count = 0
                    while (count < chars.size) { val n = reader.read(chars, count, chars.size - count); if (n < 0) break; count += n }
                    require(count < chars.size) { "Response too large" }; String(chars, 0, count)
                }.orEmpty()
                val json = JSONObject(text)
                if (status in 200..299 && json.optBoolean("requires_review") && !json.optBoolean("saved") && json.optString("mode") == mode && json.has("items")) result = json
                else problem = json.optString("message", "Voice entry unavailable. Nothing was saved.").take(300)
            } catch (_: Exception) { problem = "Voice request failed. Nothing was saved. Check your connection before trying again." }
            finally { connection?.disconnect() }
            val finalResult = result; val finalProblem = problem
            main.post {
                if (isAuthenticated && prefs.getString("access_token", null) == token) callback(finalResult, finalProblem)
                else callback(null, "Session changed. Please reopen voice entry.")
            }
        }.start()
    }

    private fun saveSession(json: JSONObject) {
        val userId = json.optJSONObject("user")?.optString("id").orEmpty()
            .ifBlank { prefs.getString("user_id", null).orEmpty() }
        prefs.edit()
            .putString("access_token", json.optString("access_token"))
            .putString("refresh_token", json.optString("refresh_token"))
            .putString("user_id", userId)
            .putBoolean("signed_out", false)
            .apply()
        ProviderPushNotifications.sync(appContext)
    }

    /** Refresh the persisted Supabase session before deciding which screen to open. */
    fun restoreSession(callback: (Boolean, String?) -> Unit) {
        val accessToken = prefs.getString("access_token", null).orEmpty()
        val refreshToken = prefs.getString("refresh_token", null).orEmpty()
        if (prefs.getBoolean("signed_out", false) || accessToken.isBlank()) {
            callback(false, null)
            return
        }
        if (refreshToken.isBlank()) {
            callback(true, null)
            return
        }
        Thread {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/auth/v1/token?grant_type=refresh_token").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 15_000
                connection.readTimeout = 20_000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("apikey", anonKey)
                connection.setRequestProperty("Authorization", "Bearer $anonKey")
                connection.outputStream.use {
                    it.write(JSONObject().put("refresh_token", refreshToken).toString().toByteArray(Charsets.UTF_8))
                }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val json = parseObject(stream?.bufferedReader()?.use { it.readText() }.orEmpty())
                if (code in 200..299 && json.optString("access_token").isNotBlank()) {
                    saveSession(json)
                    main.post { callback(true, null) }
                } else if (code == 400 || code == 401 || code == 403) {
                    prefs.edit().clear().putBoolean("signed_out", true).apply()
                    main.post { callback(false, "Your session expired. Please log in again.") }
                } else {
                    // A temporary server failure must not erase a valid saved login.
                    main.post { callback(true, null) }
                }
            } catch (_: Exception) {
                // Keep the saved session during a temporary network outage. Authenticated
                // calls will refresh it automatically once connectivity returns.
                main.post { callback(true, null) }
            } finally {
                connection?.disconnect()
            }
        }.start()
    }

    fun sendOtp(phone: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/auth/v1/otp",
        body = JSONObject().put("phone", "+91$phone").put("create_user", true),
        authenticated = false
    ) { code, json -> callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Unable to send OTP"))) }

    fun beginAuthentication(phone: String, callback: (AuthResult) -> Unit) {
        if (developmentAuthEnabled && phone in developmentPhones) {
            main.post { callback(AuthResult(true, "Use development OTP 123456")) }
        } else sendOtp(phone, callback)
    }

    fun verifyOtp(phone: String, token: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/auth/v1/verify",
        body = JSONObject().put("type", "sms").put("phone", "+91$phone").put("token", token),
        authenticated = false
    ) { code, json ->
        if (code in 200..299 && json.has("access_token")) {
            saveSession(json)
            callback(AuthResult(true))
        } else callback(AuthResult(false, errorMessage(json, "OTP verification failed")))
    }

    fun completeAuthentication(phone: String, token: String, callback: (AuthResult) -> Unit) {
        if (developmentAuthEnabled && phone in developmentPhones) {
            if (token != "123456") {
                main.post { callback(AuthResult(false, "For this development number, enter OTP 123456")) }
                return
            }
            // Reuse the same anonymous development identity after an in-app
            // sign-out so its draft/provider application remains addressable.
            if (prefs.getBoolean("development_session", false) && prefs.getString("development_phone","")==phone && !prefs.getString("refresh_token", null).isNullOrBlank()) {
                prefs.edit().putBoolean("signed_out", false).apply()
                claimSeededProvider(phone,callback)
                return
            }
            if(prefs.getBoolean("development_session",false))prefs.edit().clear().apply()
            createAnonymousDevelopmentSession(phone, callback)
        } else verifyOtp(phone, token, callback)
    }

    private fun createAnonymousDevelopmentSession(phone: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/auth/v1/signup",
        body = JSONObject().put("data", JSONObject()
            .put("zomeal_test_phone", "+91$phone")
            .put("account_type", "PROVIDER_TEST")),
        authenticated = false
    ) { code, json ->
        if (code in 200..299 && json.has("access_token")) {
            saveSession(json)
            prefs.edit()
                .putBoolean("development_session", true)
                .putString("development_phone",phone)
                .apply()
            claimSeededProvider(phone,callback)
        } else callback(AuthResult(false, errorMessage(json, "Anonymous sign-ins must be enabled in Supabase Authentication settings")))
    }

    private fun claimSeededProvider(phone:String,callback:(AuthResult)->Unit){
        if(phone=="9999999999"){main.post{callback(AuthResult(true))};return}
        requestAsync(
            path="/rest/v1/rpc/provider_claim_seeded_test_account",
            body=JSONObject().put("target_phone",phone),authenticated=true
        ){code,json->callback(if(code in 200..299)AuthResult(true) else AuthResult(false,errorMessage(json,"This demo provider account could not be opened")))}
    }

    fun saveDraft(payload: JSONObject, callback: ((AuthResult) -> Unit)? = null) = requestAsync(
        path = "/rest/v1/rpc/save_provider_form_draft",
        body = JSONObject()
            .put("target_provider_id", JSONObject.NULL)
            .put("scope_name", "provider_mobile_onboarding")
            .put("draft_payload", payload),
        authenticated = true
    ) { code, json -> callback?.invoke(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Draft could not be saved"))) }

    fun savePrimaryDeliveryContact(name: String, phone: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_upsert_primary_delivery_contact",
        body = JSONObject().put("contact_name", name.trim().ifBlank { JSONObject.NULL }).put("contact_phone", phone),
        authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Delivery contact could not be saved"))) }

    fun loadDraft(callback: (JSONObject?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/get_provider_form_draft",
        body = JSONObject().put("target_provider_id", JSONObject.NULL).put("scope_name", "provider_mobile_onboarding"),
        authenticated = true
    ) { code, json ->
        if (code !in 200..299 || json.length() == 0 || json.toString() == "null") callback(null)
        else callback(json.optJSONObject("payload"))
    }

    fun submitApplication(payload: JSONObject, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/submit_provider_mobile_application",
        body = JSONObject().put("payload", payload),
        authenticated = true
    ) { code, json ->
        if (code !in 200..299) {
            callback(AuthResult(false, errorMessage(json, "Application could not be submitted")))
            return@requestAsync
        }
        val providerId = json.optString("provider_id")
        if (providerId.isBlank()) {
            callback(AuthResult(false, "Provider record was not returned"))
            return@requestAsync
        }
        val finishWeekly:()->Unit={syncWeeklyPrices(ProviderDraft.toJson(), null) { weeklyResult ->
            if (weeklyResult.success) uploadAllSelectedMedia(providerId, callback = callback) else callback(weeklyResult)
        }}
        if (ProviderDraft.bothEnabled) {
            requestAsync(
                path = "/rest/v1/rpc/provider_set_combined_package_values",
                body = JSONObject().put("target_lunch_daily_rupees", ProviderDraft.bothLunchDailyPrice.toDoubleOrNull() ?: 0.0),
                authenticated = true
            ) { splitCode, splitJson ->
                if (splitCode in 200..299) finishWeekly()
                else callback(AuthResult(false, errorMessage(splitJson, "Combined lunch and dinner values could not be saved")))
            }
        } else finishWeekly()
    }

    /**
     * Active listings remain customer-visible while this complete replacement
     * workspace is reviewed. New prices, menus and photographs are staged as
     * pending rather than overwriting the approved catalogue in-place.
     */
    fun submitActiveBusinessUpdate(payload: JSONObject, onProgress: (String) -> Unit = {}, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_submit_business_update",
        body = JSONObject().put("payload", payload),
        authenticated = true
    ) { code, json ->
        if (code !in 200..299) {
            callback(AuthResult(false, errorMessage(json, "Business changes could not be submitted")))
            return@requestAsync
        }
        val providerId = json.optString("provider_id")
        val changeRequestId = json.optString("change_request_id")
        if (providerId.isBlank()) {
            callback(AuthResult(false, "Provider record was not returned"))
            return@requestAsync
        }
        syncWeeklyPrices(ProviderDraft.toJson(), changeRequestId.ifBlank { null }) { weeklyResult ->
        if (!weeklyResult.success) { callback(weeklyResult); return@syncWeeklyPrices }
        uploadAllSelectedMedia(providerId, changeRequestId.ifBlank { null }, onlyChanged = true, onProgress = onProgress) { mediaResult ->
            if (!mediaResult.success) { callback(mediaResult); return@uploadAllSelectedMedia }
            // Delivery contacts are saved explicitly in Photos & delivery, not on menu submission.
            ProviderDraft.acceptCurrentAsBaseline()
            callback(AuthResult(true, "Changes submitted for Zomeal approval. Your current listing remains active."))
        }}
    }

    private fun syncWeeklyPrices(payload:JSONObject, changeRequestId:String?, callback:(AuthResult)->Unit)=requestAsync(
        path="/rest/v1/rpc/provider_sync_weekly_packages",
        body=JSONObject().put("payload",payload).put("target_change_request",changeRequestId?.let{it}?:JSONObject.NULL),
        authenticated=true
    ){code,json->callback(if(code in 200..299)AuthResult(true) else AuthResult(false,errorMessage(json,"Weekly package prices could not be saved")))}

    fun loadApplicationStatus(callback: (JSONObject?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_application_status",
        body = JSONObject(),
        authenticated = true
    ) { code, json -> callback(if (code in 200..299) json else null) }

    fun loadSubmittedApplication(markPhotoBaseline: Boolean = true, callback: (JSONObject?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_submitted_application",
        body = JSONObject(),
        authenticated = true
    ) { code, json ->
        val candidate = if (code in 200..299) json.optJSONObject("payload") else null
        // Never replace the in-memory approved listing with an empty historical
        // onboarding draft. The database RPC now falls back to the latest full
        // accepted/requested snapshot; this guard also keeps older deployments
        // from rendering a completely blank editor.
        val payload = candidate?.takeIf { it.optString("businessName").isNotBlank() }
        if (payload != null) {
            restoreSubmittedPayload(payload, markPhotoBaseline, callback)
        } else {
            // Older/seeded active providers may have a fully approved catalogue
            // but no historical mobile-onboarding snapshot. Reconstruct an
            // editable draft from the live provider read model instead of
            // leaving Manage Business unresponsive.
            loadProviderProfileHub { profile, _ ->
                val reconstructed = profile?.takeIf { it.optString("provider_id").isNotBlank() }?.let(::profileHubToDraft)
                if (reconstructed != null) {
                    restoreSubmittedPayload(reconstructed, markPhotoBaseline, callback)
                } else callback(null)
            }
        }
    }

    private fun restoreSubmittedPayload(payload: JSONObject, markPhotoBaseline: Boolean, callback: (JSONObject?) -> Unit) {
        requestAsync(
            path = "/rest/v1/rpc/provider_approved_service_areas",
            body = JSONObject(),
            authenticated = true
        ) { code, json ->
            if (code in 200..299) {
                val merged = linkedMapOf<String, JSONObject>()
                val approved = json.optJSONArray("servicePincodes") ?: JSONArray()
                val requested = payload.optJSONArray("servicePincodes") ?: JSONArray()
                for (index in 0 until approved.length()) approved.optJSONObject(index)?.let { row ->
                    row.optString("value").takeIf { it.isNotBlank() }?.let { merged[it] = row }
                }
                for (index in 0 until requested.length()) requested.optJSONObject(index)?.let { row ->
                    row.optString("value").takeIf { it.isNotBlank() }?.let { merged[it] = row }
                }
                if (merged.isNotEmpty()) payload.put("servicePincodes", JSONArray().apply { merged.values.forEach(::put) })
            }
            ProviderDraft.restore(payload)
            if (markPhotoBaseline) ProviderDraft.markEditBaseline(payload)
            callback(payload)
        }
    }

    private fun profileHubToDraft(profile: JSONObject): JSONObject {
        val packageRows = profile.optJSONArray("packages") ?: JSONArray()
        var lunchPrice = ""; var dinnerPrice = ""; var bothPrice = ""
        var weeklyLunchPrice = ""; var weeklyDinnerPrice = ""; var weeklyBothPrice = ""
        var lunchEnabled = false; var dinnerEnabled = false; var bothEnabled = false
        for (index in 0 until packageRows.length()) {
            val item = packageRows.optJSONObject(index) ?: continue
            val rupees = (item.optLong("price_paise") / 100L).toString()
            val weekly = item.optInt("duration_days",30) == 7
            when (item.optString("kind")) {
                "LUNCH_ONLY" -> { lunchEnabled = true; if(weekly) weeklyLunchPrice=rupees else lunchPrice = rupees }
                "DINNER_ONLY" -> { dinnerEnabled = true; if(weekly) weeklyDinnerPrice=rupees else dinnerPrice = rupees }
                "LUNCH_AND_DINNER" -> { bothEnabled = true; if(weekly) weeklyBothPrice=rupees else bothPrice = rupees }
            }
        }
        val menuDays = JSONArray().apply {
            repeat(7) { dayIndex ->
                val lunch = JSONArray(); val dinner = JSONArray()
                val lunchSides = mutableListOf<String>(); val dinnerSides = mutableListOf<String>()
                val rows = profile.optJSONArray("weekly_menu") ?: JSONArray()
                for (rowIndex in 0 until rows.length()) {
                    val row = rows.optJSONObject(rowIndex) ?: continue
                    if (row.optInt("day_of_week") != dayIndex + 1) continue
                    val target = if (row.optString("meal_slot").equals("LUNCH", true)) lunch else dinner
                    val sides = if (row.optString("meal_slot").equals("LUNCH", true)) lunchSides else dinnerSides
                    val items = row.optJSONArray("items") ?: JSONArray()
                    for (itemIndex in 0 until items.length()) {
                        val item = items.optJSONObject(itemIndex) ?: continue
                        if (item.optString("category").equals("MAIN_COURSE", true)) {
                            target.put(JSONObject()
                                .put("name", item.optString("name"))
                                .put("description", item.optString("description").takeUnless { it.equals("null", true) }.orEmpty())
                                .put("foodType", when (item.optString("dietary_type")) { "NON_VEG" -> "Non-Veg"; "VEGAN" -> "Vegan"; else -> "Veg" })
                                .put("photo", item.optString("photo_path").takeUnless { it.equals("null", true) }.orEmpty()))
                        } else if (item.optString("name").isNotBlank()) sides += item.optString("name")
                    }
                }
                put(JSONObject().put("day", listOf("Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday")[dayIndex])
                    .put("lunchFixed", lunchSides.joinToString(", ")).put("dinnerFixed", dinnerSides.joinToString(", "))
                    .put("lunch", lunch).put("dinner", dinner))
            }
        }
        val pincode = profile.optString("pincode")
        return JSONObject()
            .put("businessName", profile.optString("provider_name"))
            .put("contactName", profile.optString("contact_name"))
            .put("category", profile.optString("category").replace('_', ' '))
            .put("address", profile.optString("address")).put("city", profile.optString("city"))
            .put("state", profile.optString("state")).put("pincode", pincode)
            .put("radius", "5").put("lunchCapacity", "50").put("dinnerCapacity", "50")
            .put("lunchEnabled", lunchEnabled).put("dinnerEnabled", dinnerEnabled).put("bothEnabled", bothEnabled)
            .put("lunchPrice", lunchPrice).put("dinnerPrice", dinnerPrice).put("bothPrice", bothPrice)
            .put("weeklyLunchPrice", weeklyLunchPrice).put("weeklyDinnerPrice", weeklyDinnerPrice).put("weeklyBothPrice", weeklyBothPrice)
            .put("bothLunchDailyPrice", if (bothPrice.isBlank()) "" else ((bothPrice.toLongOrNull() ?: 0L) / 60L).toString())
            .put("profilePhoto", profile.optString("profile_photo_path")).put("kitchenPhoto", profile.optString("kitchen_photo_path"))
            .put("mealPhoto", profile.optString("meal_photo_path"))
            .put("servicePincodes", JSONArray().put(JSONObject().put("value", pincode).put("areaName", profile.optString("city")).put("verified", pincode.length == 6)))
            .put("menus", menuDays).put("savedMenuDays", JSONArray().apply { repeat(7) { put(true) } })
    }

    fun loadLatestBusinessChange(callback: (JSONObject?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_latest_business_change",
        body = JSONObject(),
        authenticated = true
    ) { code, json -> callback(if (code in 200..299) json else null) }

    fun loadDailyDashboard(slot: String, date: String? = null, callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_daily_dashboard",
        body = JSONObject().put("target_slot", slot).put("target_date", date?.takeIf { it.isNotBlank() } ?: JSONObject.NULL),
        authenticated = true
    ) { code, json ->
        if (code in 200..299) callback(json, null)
        else callback(null, errorMessage(json, "Dashboard could not be loaded"))
    }

    internal fun routeRequest(kitchen:String, plan:JSONObject? = null, name:String? = null, mobile:String? = null,
        done:(JSONObject?,String?)->Unit) {
        val body = (plan ?: JSONObject()).put("kitchen",kitchen)
        if (mobile != null) body.put("mobile",mobile).put("rider_name",name)
        val action = if (plan == null) "partner_riders" else "partner_save_routes"
        requestAsync("/rest/v1/rpc/$action",body,true) { code,json ->
            if (code in 200..299) done(json,null)
            else done(null,if(code == 409) "This mobile number is already registered." else errorMessage(json,"Could not update deliveries. Refresh and retry."))
        }
    }

    fun loadDeliveryShare(slot: String, date: String, riderId: String, callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_delivery_share",
        body = JSONObject().put("target_slot", slot).put("target_date", date).put("target_rider", riderId), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Delivery list could not be loaded")) }

    fun finishDeliveries(slot: String, date: String, ids: List<String>, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/partner_finish_deliveries",
        body = JSONObject().put("target_slot",slot).put("target_date",date).put("expected_meals",JSONArray(ids)),
        authenticated = true
    ) { code, json ->
        callback(when {
            code == 404 -> AuthResult(false,"Delivery confirmation needs the server safety update.")
            code in 200..299 && ids.isNotEmpty() && json?.optInt("updated")==ids.size -> AuthResult(true)
            else -> AuthResult(false,errorMessage(json,"Refresh and review deliveries before retrying."))
        })
    }

    fun advanceKitchenStage(slot: String, date: String, stage: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_advance_kitchen_stage",
        body = JSONObject().put("target_slot", slot).put("target_date", date).put("new_stage", stage), authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Kitchen progress could not be saved"))) }

    fun assignDeliveryBatch(personnelId: String, slot: String, count: Int, date: String? = null, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_assign_delivery_batch",
        body = JSONObject().put("target_personnel_id", personnelId).put("target_slot", slot)
            .put("target_date", date?.takeIf { it.isNotBlank() } ?: JSONObject.NULL).put("maximum_meals", count),
        authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Delivery batch could not be assigned"))) }

    fun autoAssignRoutes(slot: String, date: String? = null, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_auto_assign_routes",
        body = JSONObject().put("target_slot", slot).put("target_date", date?.takeIf { it.isNotBlank() } ?: JSONObject.NULL),
        authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true, "${json.optInt("assigned")} meals assigned") else AuthResult(false, errorMessage(json, "Routes could not be assigned"))) }

    fun loadDemoPayments(callback: (JSONObject?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/partner_demo_payments", body = JSONObject(), authenticated = true
    ) { code, json -> callback(if(code in 200..299)json else null) }

    fun loadEarningsSummary(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_earnings_summary",
        body = JSONObject(),
        authenticated = true
    ) { code, json ->
        if (code in 200..299) callback(json, null)
        else callback(null, errorMessage(json, "Earnings could not be loaded"))
    }

    fun requestPayout(amountPaise: Long, method: String, note: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_request_payout",
        body = JSONObject().put("target_amount_paise", amountPaise).put("target_method", method)
            .put("target_note", note.ifBlank { JSONObject.NULL }),
        authenticated = true
    ) { code, json ->
        callback(if (code in 200..299) AuthResult(true, "Payout request submitted")
        else AuthResult(false, errorMessage(json, "Payout request could not be submitted")))
    }

    fun requestAdvance(amountPaise: Long, purpose: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_request_advance",
        body = JSONObject().put("target_amount_paise", amountPaise).put("target_purpose", purpose),
        authenticated = true
    ) { code, json ->
        callback(if (code in 200..299) AuthResult(true, "Advance request submitted for review")
        else AuthResult(false, errorMessage(json, "Advance request could not be submitted")))
    }

    fun loadCommissionSummary(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_commission_summary",
        body = JSONObject().put("target_provider", JSONObject.NULL), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Commission profile could not be loaded")) }

    fun kitchenBook(month: String, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_statement", JSONObject().put("target_month",month), callback)
    fun inventoryReview(days:Int,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_inventory_review",JSONObject().put("review_days",days),callback)
    fun stockCycles(callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_stock_cycles_book",JSONObject(),callback)
    fun stockReference(callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_stock_reference",JSONObject(),callback)
    fun compareStockCycle(id:String,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_stock_cycle_compare",JSONObject().put("cycle_id",id),callback)
    fun saveStockCycle(payload:JSONObject,callback:(JSONObject?,String?,Boolean)->Unit)=requestAsync("/rest/v1/rpc/provider_stock_cycle_save",JSONObject().put("payload",payload),true){code,json->
        // P0001 is an explicit PostgreSQL exception: this transaction rolled back.
        // Timeouts and unknown outcomes must retain the identical retry payload.
        val rejected=code==400&&json?.optString("code")=="P0001"
        if(code in 200..299)callback(json,null,false) else callback(null,errorMessage(json,"Stock count could not be saved"),rejected)
    }
    fun reconcileInventory(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_inventory_reconcile",JSONObject().put("payload",payload),callback)
    fun recipeBook(callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_recipe_book",JSONObject(),callback)
    fun saveRecipe(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_recipe_save",JSONObject().put("payload",payload),callback)
    fun saveInventory(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_inventory_save",JSONObject().put("payload",payload),callback)
    fun cashBook(callback:(JSONObject?,String?)->Unit) = kitchenRpc("partner_cash_book",JSONObject(),callback)
    fun reportCash(subscription:String, amount:Long, receipt:String, deposit:String, callback:(JSONObject?,String?)->Unit) =
        kitchenRpc("partner_cash_report",JSONObject().put("subscription",subscription).put("amount",amount)
            .put("receipt_no",receipt).put("deposit",deposit),callback)
    fun transactionMonths(callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_transaction_months", JSONObject(), callback)
    fun transactionPage(month: String, time: String?, id: String?, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_transaction_page", JSONObject().put("target_month",month).put("before_time",time ?: JSONObject.NULL).put("before_id",id ?: JSONObject.NULL), callback)
    fun staffMonth(month:String,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_month",JSONObject().put("target_month",month),callback)
    fun saveStaff(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_save",JSONObject().put("payload",payload),callback)
    fun saveStaffSheet(rows:org.json.JSONArray,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_save_sheet",JSONObject().put("rows",rows),callback)
    fun staffAttendance(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_attend",JSONObject().put("payload",payload),callback)
    fun approveStaffSalary(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_approve_attendance",JSONObject().put("payload",payload),callback)
    fun payStaffSalary(payload:JSONObject,callback:(JSONObject?,String?)->Unit)=kitchenRpc("provider_staff_pay",JSONObject().put("payload",payload),callback)
    fun saveKitchenReview(payload: JSONObject, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_review_save", JSONObject().put("payload",payload), callback)
    fun kitchenRepeatSetting(rootId:String,revision:Int,enabled:Boolean,callback:(JSONObject?,String?)->Unit) = kitchenRpc("provider_kitchen_repeat_setting",JSONObject().put("root_id",rootId).put("expected_revision",revision).put("enabled",enabled),callback)
    fun saveKitchenEntry(payload: JSONObject, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_save",JSONObject().put("payload",payload),callback)
    fun saveKitchenSheet(rows: org.json.JSONArray, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_save_sheet",JSONObject().put("rows",rows),callback)
    fun voidKitchenEntry(id: String, revision: Int, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_void",JSONObject().put("target_id",id).put("target_revision",revision),callback)
    fun repeatKitchenEntry(id: String, month: String, callback: (JSONObject?, String?) -> Unit) = kitchenRpc("provider_kitchen_repeat",JSONObject().put("target_id",id).put("target_month",month),callback)
    fun loadDemoPreview(callback:(JSONObject?,String?)->Unit) = kitchenRpc("provider_demo_preview",JSONObject(),callback)
    fun support(op:String,args:JSONObject,callback:(JSONObject?,String?)->Unit) =
        kitchenRpc("support_workspace",JSONObject().put("op",op).put("args",args),callback)
    private fun kitchenRpc(name:String,body:JSONObject,callback:(JSONObject?,String?)->Unit) = requestAsync("/rest/v1/rpc/$name",body,true) { code,json ->
        if(code in 200..299) callback(json,null) else callback(null,errorMessage(json,"Kitchen records could not be saved or loaded"))
    }

    fun loadProviderProfileHub(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_profile_hub",
        body = JSONObject(), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Provider profile could not be loaded")) }

    fun loadApprovedServiceAreas(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_approved_service_areas", body = JSONObject(), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Approved service areas could not be loaded")) }

    fun approvedMedia(path:String,evidence:Boolean=false,callback:(Bitmap?)->Unit){
        if(path.isBlank()){callback(null);return}
        Thread{
            val bitmap=runCatching{
                val encoded=path.split('/').joinToString("/"){URLEncoder.encode(it,"UTF-8").replace("+","%20")}
                val bucket=if(evidence)"complaint-evidence" else "provider-media"
                val connection=(URL("$baseUrl/storage/v1/object/authenticated/$bucket/$encoded").openConnection() as HttpURLConnection).apply{
                    connectTimeout=12000;readTimeout=20000;setRequestProperty("apikey",anonKey);setRequestProperty("Authorization","Bearer ${prefs.getString("access_token","")}")
                }
                val result=if(connection.responseCode in 200..299)connection.inputStream.use(BitmapFactory::decodeStream) else null
                connection.disconnect();result
            }.getOrNull();main.post{callback(bitmap)}
        }.start()
    }

    fun loadPayoutDestination(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_payout_destination", body = JSONObject(), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Payout details could not be loaded")) }

    fun savePayoutDestination(method: String, holder: String, upi: String, account: String, ifsc: String, bank: String, note: String, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_save_payout_destination",
        body = JSONObject().put("target_method", method).put("target_holder", holder)
            .put("target_upi", upi.ifBlank { JSONObject.NULL }).put("target_account", account.ifBlank { JSONObject.NULL })
            .put("target_ifsc", ifsc.ifBlank { JSONObject.NULL }).put("target_bank", bank.ifBlank { JSONObject.NULL })
            .put("target_note", note.ifBlank { JSONObject.NULL }), authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true, "Payout details sent for verification") else AuthResult(false, errorMessage(json, "Payout details could not be saved"))) }

    fun mealFeedback(offset:Int,callback:(JSONObject?,String?)->Unit)=requestAsync(
        "/rest/v1/rpc/meal_feedback_feed",JSONObject().put("target_offset",offset),true
    ){code,json->if(code in 200..299)callback(json,null) else callback(null,errorMessage(json,"Feedback unavailable"))}
    fun datedMenuChanges(payload:JSONObject?=null,callback:(JSONObject?,String?)->Unit)=requestAsync(
        "/rest/v1/rpc/provider_dated_menu_changes",JSONObject().put("payload",payload?:JSONObject.NULL),true
    ){code,json->if(code in 200..299)callback(json,null) else callback(null,errorMessage(json,"Menu changes unavailable"))}
    internal fun subscribers(kitchen:String, details:Boolean, row:JSONObject?=null, label:String?=null, rider:String="",
        done:(JSONObject?,String?)->Unit) {
        val body=JSONObject().put("kitchen",kitchen).put("details",details)
        if(row!=null) body.put("target_subscription",row.getString("id")).put("expected_address",row.getJSONObject("address")).put("label",label)
        if(row!=null && rider.isNotBlank()) body.put("chosen_rider",rider)
        requestAsync("/rest/v1/rpc/partner_subscriber_routes",body,true) { code,json ->
            if(code in 200..299) done(json,null) else done(null,errorMessage(json,"Could not update subscriber list"))
        }
    }

    fun loadNotifications(callback: (JSONObject?, String?) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_notification_feed",
        body = JSONObject().put("target_limit", 75), authenticated = true
    ) { code, json -> if (code in 200..299) callback(json, null) else callback(null, errorMessage(json, "Notifications could not be loaded")) }

    fun markNotificationsRead(notificationId: String? = null, callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_mark_notifications_read",
        body = JSONObject().put("target_notification", notificationId ?: JSONObject.NULL), authenticated = true
    ) { code, json -> callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(json, "Notification could not be updated"))) }

    fun resumeReturnedApplication(callback: (AuthResult) -> Unit) = requestAsync(
        path = "/rest/v1/rpc/provider_resume_application",
        body = JSONObject(),
        authenticated = true
    ) { code, json ->
        if (code in 200..299) { ProviderDraft.restore(json); callback(AuthResult(true)) }
        else callback(AuthResult(false, errorMessage(json, "Application cannot be edited yet")))
    }

    fun signOut() {
        if (developmentAuthEnabled && prefs.getBoolean("development_session", false)) {
            prefs.edit().putBoolean("signed_out", true).apply()
        } else {
            prefs.edit().clear().apply()
        }
    }

    private fun requestAsync(path: String, body: JSONObject, authenticated: Boolean, callback: (Int, JSONObject) -> Unit) {
        if (!isConfigured) {
            main.post { callback(0, JSONObject().put("message", "Supabase URL and anon key are not configured in local.properties")) }
            return
        }
        Thread {
            try {
                var response = executeJsonRequest(path, body, authenticated)
                if (authenticated && response.first == 401 && refreshSessionBlocking()) {
                    response = executeJsonRequest(path, body, true)
                }
                main.post { callback(response.first, response.second) }
            } catch (error: Exception) {
                main.post { callback(0, JSONObject().put("message", error.message ?: "Network error")) }
            }
        }.start()
    }

    private fun executeJsonRequest(path: String, body: JSONObject, authenticated: Boolean): Pair<Int, JSONObject> {
        var connection: HttpURLConnection? = null
        return try {
            connection = URL(baseUrl + path).openConnection() as HttpURLConnection
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("apikey", anonKey)
            val accessToken = prefs.getString("access_token", null)
            connection.setRequestProperty("Authorization", "Bearer ${if (authenticated) accessToken else anonKey}")
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            code to parseObject(raw)
        } finally { connection?.disconnect() }
    }

    private fun refreshSessionBlocking(): Boolean {
        val refreshToken = prefs.getString("refresh_token", null)?.takeIf { it.isNotBlank() } ?: return false
        var connection: HttpURLConnection? = null
        return try {
            connection = URL("$baseUrl/auth/v1/token?grant_type=refresh_token").openConnection() as HttpURLConnection
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("apikey", anonKey)
            connection.setRequestProperty("Authorization", "Bearer $anonKey")
            connection.outputStream.use { it.write(JSONObject().put("refresh_token", refreshToken).toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            if (code !in 200..299) return false
            val json = parseObject(connection.inputStream.bufferedReader().use { it.readText() })
            val newAccess = json.optString("access_token")
            if (newAccess.isBlank()) return false
            prefs.edit().putString("access_token", newAccess)
                .putString("refresh_token", json.optString("refresh_token").ifBlank { refreshToken }).apply()
            true
        } catch (_: Exception) { false }
        finally { connection?.disconnect() }
    }

    private data class PendingMedia(val uri: String, val type: String, val dishName: String?, val alt: String)

    private fun uploadAllSelectedMedia(providerId: String, changeRequestId: String? = null, onlyChanged: Boolean = false, onProgress: (String) -> Unit = {}, callback: (AuthResult) -> Unit) {
        val media = mutableListOf<PendingMedia>()
        ProviderDraft.profilePhoto?.let { media += PendingMedia(it, "OWNER_PROFILE", null, ProviderDraft.businessName + " owner") }
        ProviderDraft.kitchenPhoto?.let { media += PendingMedia(it, "KITCHEN", null, ProviderDraft.businessName + " kitchen") }
        ProviderDraft.mealPhoto?.let { media += PendingMedia(it, "MEAL", null, ProviderDraft.businessName + " meal") }
        ProviderDraft.menus.forEach { day -> (day.lunch + day.dinner).forEach { dish ->
            dish.photo?.let { if (dish.name.isNotBlank()) media += PendingMedia(it, "MENU_ITEM", dish.name, dish.name) }
        } }
        val selected = media.distinctBy { it.uri + it.type + it.dishName }
            .filter { !onlyChanged || ((it.uri.startsWith("content:") || it.uri.startsWith("file:")) && ProviderDraft.isNewOrReplacedPhoto(it.uri)) }
        if (selected.isEmpty()) { callback(AuthResult(true)); return }
        uploadNext(providerId, changeRequestId, selected, 0, onProgress, callback)
    }

    private fun uploadNext(providerId: String, changeRequestId: String?, media: List<PendingMedia>, index: Int, onProgress: (String) -> Unit, callback: (AuthResult) -> Unit) {
        if (index >= media.size) { callback(AuthResult(true)); return }
        onProgress("Uploading photo ${index + 1} of ${media.size}. Keep the app open; photos become visible only after approval.")
        val item = media[index]
        val uri = android.net.Uri.parse(item.uri)
        Thread {
            try {
                val resolver = appContext.contentResolver
                val mime = resolver.getType(uri)?.takeIf { it in setOf("image/jpeg", "image/png", "image/webp") } ?: "image/jpeg"
                val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw IllegalStateException("A previously selected photo is no longer accessible. Please return to the relevant menu or photos step and select it again.")
                if (bytes.isEmpty() || bytes.size > 5 * 1024 * 1024) throw IllegalStateException("Each photo must be between 1 byte and 5 MB")
                val extension = when (mime) { "image/png" -> "png"; "image/webp" -> "webp"; else -> "jpg" }
                val path = "$providerId/${item.type.lowercase()}/${UUID.randomUUID()}.$extension"
                uploadStorageObject(path, mime, bytes) { uploadResult ->
                    if (!uploadResult.success) { callback(uploadResult); return@uploadStorageObject }
                    requestAsync(
                        if (changeRequestId == null) "/rest/v1/rpc/provider_register_uploaded_media" else "/rest/v1/rpc/provider_register_change_media",
                        JSONObject().apply { if (changeRequestId != null) put("target_change_request_id", changeRequestId) }
                            .put("target_provider_id", providerId).put("target_menu_item_name", item.dishName ?: JSONObject.NULL)
                            .put("media_kind", item.type).put("object_path", path).put("mime", mime)
                            .put("bytes", bytes.size).put("alt_text_value", item.alt), true
                    ) { code, json ->
                        if (code in 200..299) uploadNext(providerId, changeRequestId, media, index + 1, onProgress, callback)
                        else callback(AuthResult(false, errorMessage(json, "Photo metadata could not be registered")))
                    }
                }
            } catch (error: Exception) { main.post { callback(AuthResult(false, error.message ?: "Photo upload failed")) } }
        }.start()
    }

    private fun uploadStorageObject(path: String, mime: String, bytes: ByteArray, callback: (AuthResult) -> Unit) {
        Thread {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$baseUrl/storage/v1/object/provider-media/$path").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"; connection.doOutput = true
                connection.connectTimeout = 20_000; connection.readTimeout = 30_000
                connection.setRequestProperty("Content-Type", mime)
                connection.setRequestProperty("apikey", anonKey)
                connection.setRequestProperty("Authorization", "Bearer ${prefs.getString("access_token", "")}")
                connection.setRequestProperty("x-upsert", "false")
                connection.outputStream.use { it.write(bytes) }
                val code = connection.responseCode
                val raw = (if (code in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
                main.post { callback(if (code in 200..299) AuthResult(true) else AuthResult(false, errorMessage(parseObject(raw), "Photo upload failed"))) }
            } catch (error: Exception) { main.post { callback(AuthResult(false, error.message ?: "Photo upload failed")) } }
            finally { connection?.disconnect() }
        }.start()
    }

    private fun parseObject(raw: String): JSONObject = try {
        when {
            raw.trim().startsWith("[") -> JSONArray(raw).optJSONObject(0) ?: JSONObject()
            raw.isBlank() || raw.trim() == "null" -> JSONObject()
            else -> JSONObject(raw)
        }
    } catch (_: Exception) { JSONObject().put("message", raw.take(200)) }

    private fun errorMessage(json: JSONObject, fallback: String): String =
        json.optString("msg").ifBlank { json.optString("message").ifBlank { json.optString("error_description").ifBlank { fallback } } }
}
