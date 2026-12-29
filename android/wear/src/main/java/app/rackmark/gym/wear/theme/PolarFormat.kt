package app.rackmark.gym.wear.theme

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.roundToLong

/** Formateadores `es-ES` con coma decimal para cifras de entrenamiento en el reloj. */
object PolarFormat {
    val WEEKDAY_LABELS = listOf("L", "M", "X", "J", "V", "S", "D")

    /** Formatea peso en kg con coma decimal (`50,0 kg`, `47,5 kg`). */
    fun kg(value: Double, decimals: Int = 1): String {
        val clean = if (value < 0.0) 0.0 else value
        val text = if (decimals <= 0) {
            clean.roundToLong().toString()
        } else {
            String.format(java.util.Locale.US, "%.${decimals}f", clean).replace('.', ',')
        }
        return "$text kg"
    }

    /** Formatea peso compacto omitiendo `,0` si es entero (`50 kg`, `47,5 kg`). */
    fun kgCompact(value: Double): String {
        val clean = if (value < 0.0) 0.0 else value
        val isWhole = kotlin.math.abs(clean - clean.roundToLong().toDouble()) < 0.01
        return if (isWhole) "${clean.roundToLong()} kg" else kg(clean, 1)
    }

    /** Formatea tonelaje en toneladas si >= 1000 kg (`12,4 t`) o en kg (`680 kg`). */
    fun tonnage(kgTotal: Int): String {
        if (kgTotal >= 1000) {
            val tons = kgTotal / 1000.0
            val formatted = String.format(java.util.Locale.US, "%.1f", tons).replace('.', ',')
            return "$formatted t"
        }
        return "$kgTotal kg"
    }

    /** Formatea un objetivo de repeticiones o segundos (`3×10`, `3×8–12`, `3×45s`). */
    fun targetBadge(sets: Int, reps: Int, repsMax: Int?, tracking: String): String {
        val suffix = if (tracking == "time") "s" else ""
        val repText = if (repsMax != null && repsMax > reps) "$reps–$repsMax$suffix" else "$reps$suffix"
        return "${sets}×$repText"
    }

    /** Formatea una fecha ISO como etiqueta relativa en español (`hoy`, `ayer`, `hace 3d`). */
    fun relativeDay(isoDate: String?, today: LocalDate = LocalDate.now()): String? {
        if (isoDate.isNullOrBlank()) return null
        val target = runCatching { LocalDate.parse(isoDate) }.getOrNull() ?: return null
        val days = ChronoUnit.DAYS.between(target, today)
        return when {
            days <= 0L -> "hoy"
            days == 1L -> "ayer"
            days < 30L -> "hace ${days}d"
            else -> {
                val monthNames = arrayOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
                "${target.dayOfMonth} ${monthNames[(target.monthValue - 1).coerceIn(0, 11)]}"
            }
        }
    }
}
