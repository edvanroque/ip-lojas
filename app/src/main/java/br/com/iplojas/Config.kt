package br.com.iplojas

import android.content.Context

/** Configuração salva no aparelho. URL e token do servidor vêm embutidos no APK (servidor.properties). */
class Config(context: Context) {
    private val p = context.getSharedPreferences("config", Context.MODE_PRIVATE)

    val url: String get() = BuildConfig.SERVIDOR_URL
    val token: String get() = BuildConfig.SERVIDOR_TOKEN

    /** Telefone só com números (DDD + número). */
    var telefone: String
        get() = p.getString("telefone", "") ?: ""
        set(v) = p.edit().putString("telefone", v.filter { it.isDigit() }).apply()

    var loja: String
        get() = p.getString("loja", "") ?: ""
        set(v) = p.edit().putString("loja", v.trim()).apply()

    var ultimoStatus: String
        get() = p.getString("ultimoStatus", "Nenhum envio ainda") ?: ""
        set(v) = p.edit().putString("ultimoStatus", v).apply()

    val cadastrado: Boolean
        get() = telefoneValido(telefone) && loja.isNotEmpty()

    val completa: Boolean
        get() = cadastrado && url.startsWith("https://") && token.isNotEmpty()

    /** Ex.: (12) 99705-1977 */
    val telefoneFormatado: String
        get() = formatar(telefone)

    companion object {
        fun telefoneValido(t: String): Boolean = t.filter { it.isDigit() }.length in 10..11

        fun formatar(t: String): String {
            val d = t.filter { it.isDigit() }
            return when (d.length) {
                11 -> "(${d.substring(0, 2)}) ${d.substring(2, 7)}-${d.substring(7)}"
                10 -> "(${d.substring(0, 2)}) ${d.substring(2, 6)}-${d.substring(6)}"
                else -> d
            }
        }
    }
}
