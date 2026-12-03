package br.com.iplojas

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Envia o IP em dois turnos por dia: manhã (9h) e tarde (15h).
 * Cada turno é um trabalho único que, ao terminar, agenda o do dia seguinte.
 * O WorkManager mantém os agendamentos depois de reiniciar o aparelho.
 */
class IpWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val turno = inputData.getString(CHAVE_TURNO) ?: turnoAgora()
        val teste = inputData.getBoolean(CHAVE_TESTE, false)
        val r = IpReporter.executar(applicationContext, turno)
        val saida = workDataOf(CHAVE_OK to r.ok, CHAVE_MSG to r.mensagem)

        // Envio agendado sem Wi-Fi/sem internet: tenta de novo mais tarde (até 5 vezes).
        if (!teste && !r.ok && r.tentarDeNovo && runAttemptCount < 5) return@withContext Result.retry()

        // Terminou (deu certo ou desistiu): agenda o mesmo turno para o dia seguinte.
        if (!teste) agendarTurno(applicationContext, turno, ExistingWorkPolicy.APPEND_OR_REPLACE)

        // Envio automático: aproveita para ver se há versão nova do app (avisa por notificação).
        if (!teste) try { Atualizador.avisarSeHouver(applicationContext) } catch (_: Exception) { }

        // Sempre "success" para não quebrar a corrente de agendamentos; o resultado vai em "ok".
        Result.success(saida)
    }

    companion object {
        const val AGORA = "envio-ip-agora"
        const val CHAVE_OK = "ok"
        const val CHAVE_MSG = "mensagem"
        private const val CHAVE_TURNO = "turno"
        private const val CHAVE_TESTE = "teste"

        /** turno -> hora do envio */
        private val TURNOS = mapOf("manha" to 9, "tarde" to 15)

        private val restricoes = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        /** Garante os dois envios diários (não mexe nos que já estão agendados). */
        fun agendarDiario(context: Context) {
            val wm = WorkManager.getInstance(context)
            wm.cancelUniqueWork("envio-ip-diario") // agendamento antigo (versões 1.0 e 1.1)
            for (turno in TURNOS.keys) agendarTurno(context, turno, ExistingWorkPolicy.KEEP)
        }

        private fun agendarTurno(context: Context, turno: String, politica: ExistingWorkPolicy) {
            val req = OneTimeWorkRequestBuilder<IpWorker>()
                .setInitialDelay(ateProximo(TURNOS.getValue(turno)), TimeUnit.MILLISECONDS)
                .setConstraints(restricoes)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.MINUTES)
                .setInputData(workDataOf(CHAVE_TURNO to turno))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork("envio-ip-$turno", politica, req)
        }

        /** Envio de teste: roda na hora, uma tentativa só, e devolve a mensagem para a tela. */
        fun enviarAgora(context: Context) {
            val req = OneTimeWorkRequestBuilder<IpWorker>()
                .setInputData(workDataOf(CHAVE_TURNO to turnoAgora(), CHAVE_TESTE to true))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(AGORA, ExistingWorkPolicy.REPLACE, req)
        }

        /** Antes do meio-dia conta como manhã; depois, tarde. */
        fun turnoAgora(): String =
            if (Calendar.getInstance().get(Calendar.HOUR_OF_DAY) < 12) "manha" else "tarde"

        /** Milissegundos até a próxima vez que o relógio marcar [hora]:00. */
        private fun ateProximo(hora: Int): Long {
            val agora = Calendar.getInstance()
            val alvo = (agora.clone() as Calendar).apply {
                set(Calendar.HOUR_OF_DAY, hora)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (!after(agora)) add(Calendar.DAY_OF_MONTH, 1)
            }
            return alvo.timeInMillis - agora.timeInMillis
        }
    }
}
