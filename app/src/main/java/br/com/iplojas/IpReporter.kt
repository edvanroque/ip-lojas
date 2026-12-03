package br.com.iplojas

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Descobre o IP externo e envia para a planilha. */
object IpReporter {

    private val SERVICOS_IP = listOf(
        "https://api.ipify.org",
        "https://icanhazip.com",
        "https://ifconfig.me/ip",
        "https://checkip.amazonaws.com",
    )

    class Resultado(val ok: Boolean, val mensagem: String, val tentarDeNovo: Boolean)

    fun executar(context: Context, turno: String): Resultado {
        val cfg = Config(context)
        if (!cfg.completa) return salvar(cfg, Resultado(false, "Configuração incompleta", false))

        val rede = tipoDeRede(context)
        if (rede == "movel" || rede == "nenhuma") {
            // Pelos dados móveis o IP seria da operadora, não da loja.
            return salvar(cfg, Resultado(false, "Sem Wi-Fi/cabo (rede: $rede) — tentará mais tarde", true))
        }

        val ip = descobrirIp() ?: return salvar(cfg, Resultado(false, "Não foi possível descobrir o IP", true))

        return try {
            val corpo = JSONObject()
                .put("token", cfg.token)
                .put("cliente", cfg.telefoneFormatado) // coluna "Telefone" na planilha
                .put("loja", cfg.loja)
                .put("ip", ip)
                .put("turno", turno)
                .put("rede", rede)
                .put("aparelho", "${Build.MANUFACTURER} ${Build.MODEL}")
                .put("versao", BuildConfig.VERSION_NAME)
            val resposta = JSONObject(postJson(cfg.url, corpo.toString()))
            if (resposta.optBoolean("ok")) {
                val extra = if (resposta.optBoolean("mudou")) " (IP MUDOU)" else ""
                salvar(cfg, Resultado(true, "Enviado (${if (turno == "manha") "manhã" else "tarde"}): $ip$extra", false))
            } else {
                salvar(cfg, Resultado(false, "Servidor recusou: ${resposta.optString("erro")}", false))
            }
        } catch (e: Exception) {
            salvar(cfg, Resultado(false, "Falha ao enviar: ${e.message}", true))
        }
    }

    private fun salvar(cfg: Config, r: Resultado): Resultado {
        val agora = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale("pt", "BR")).format(Date())
        cfg.ultimoStatus = "$agora — ${r.mensagem}"
        return r
    }

    private fun tipoDeRede(context: Context): String {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return "nenhuma"
        return when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "cabo"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "movel"
            else -> "outra"
        }
    }

    private fun descobrirIp(): String? {
        val regex = Regex("^[0-9a-fA-F.:]{3,45}$")
        for (servico in SERVICOS_IP) {
            try {
                val ip = get(servico).trim()
                if (regex.matches(ip)) return ip
            } catch (_: Exception) {
                // tenta o próximo serviço
            }
        }
        return null
    }

    private fun abrir(url: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 20_000
        }

    private fun get(url: String): String {
        val c = abrir(url)
        try {
            if (c.responseCode !in 200..299) throw RuntimeException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }

    /**
     * O Apps Script processa o POST e responde com um redirecionamento (302)
     * para outra URL onde está o JSON de resposta; por isso seguimos manualmente com GET.
     */
    private fun postJson(url: String, json: String): String {
        val c = abrir(url).apply {
            requestMethod = "POST"
            doOutput = true
            instanceFollowRedirects = false
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
        try {
            c.outputStream.use { it.write(json.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            return when (code) {
                in 200..299 -> c.inputStream.bufferedReader().use { it.readText() }
                in 300..399 -> get(c.getHeaderField("Location") ?: throw RuntimeException("Redirect sem destino"))
                else -> throw RuntimeException("HTTP $code")
            }
        } finally {
            c.disconnect()
        }
    }
}
