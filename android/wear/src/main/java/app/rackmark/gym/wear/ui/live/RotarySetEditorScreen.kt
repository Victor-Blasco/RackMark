package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Picker
import androidx.wear.compose.material3.PickerDefaults
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.rememberPickerState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons
import kotlin.math.roundToInt

private enum class EditorTab { WEIGHT, REPS, RIR }

private val WEIGHT_STEPS = listOf(2.5, 1.0, 0.5, 5.0)
private val TabShape = RoundedCornerShape(50)
private val ChipShape = RoundedCornerShape(10.dp)

/** Wear 06 — Editor con bisel rotatorio (`Peso | Reps | RIR`, paso configurable, `[I/D]`, tipo `[W/S/F/D]`). */
@Composable
fun RotarySetEditorScreen(
    initialSet: LiveSet,
    initialStep: Double,
    tracking: String,
    unilateralDefault: Boolean,
    headerText: String,
    onSave: (LiveSet) -> Unit,
) {
    var activeTab by remember { mutableStateOf(EditorTab.WEIGHT) }
    var step by remember {
        mutableDoubleStateOf(
            WEIGHT_STEPS.firstOrNull { kotlin.math.abs(it - initialStep) < 0.01 } ?: 2.5,
        )
    }
    var weight by remember { mutableDoubleStateOf(initialSet.w) }
    var reps by remember { mutableStateOf(initialSet.r.coerceIn(0, 120)) }
    var repsL by remember { mutableStateOf(initialSet.rL ?: initialSet.r.coerceIn(0, 120)) }
    var repsR by remember { mutableStateOf(initialSet.rR ?: initialSet.r.coerceIn(0, 120)) }
    var unilateral by remember { mutableStateOf(unilateralDefault || (initialSet.rL != null && initialSet.rR != null)) }
    var editLeftSide by remember { mutableStateOf(true) }
    var rir by remember { mutableStateOf(initialSet.rir) }
    var kind by remember { mutableStateOf(initialSet.kind) }

    val focusRequester = remember { FocusRequester() }
    LaunchedEffect(activeTab, step, unilateral, editLeftSide) {
        runCatching { focusRequester.requestFocus() }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxSize()
                .padding(top = 28.dp, bottom = 54.dp, start = 16.dp, end = 16.dp),
        ) {
            Text(
                text = headerText,
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = PolarColors.InkMuted,
                maxLines = 1,
            )
            Spacer(modifier = Modifier.height(6.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EditorTabPill("Peso", activeTab == EditorTab.WEIGHT) { activeTab = EditorTab.WEIGHT }
                EditorTabPill(
                    if (tracking == "time") "Seg" else "Reps",
                    activeTab == EditorTab.REPS,
                ) { activeTab = EditorTab.REPS }
                EditorTabPill("RIR", activeTab == EditorTab.RIR) { activeTab = EditorTab.RIR }
            }

            if (activeTab == EditorTab.REPS && unilateral) {
                Spacer(modifier = Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    EditorTabPill("I: $repsL", editLeftSide) { editLeftSide = true }
                    EditorTabPill("D: $repsR", !editLeftSide) { editLeftSide = false }
                }
            }

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when (activeTab) {
                    EditorTab.WEIGHT -> {
                        val options = remember(step) {
                            val maxCount = (250.0 / step).roundToInt().coerceAtLeast(1)
                            List(maxCount + 1) { idx -> (idx * step * 100.0).roundToInt() / 100.0 }
                        }
                        val initialIdx = remember(step) {
                            options.indices.minByOrNull { kotlin.math.abs(options[it] - weight) } ?: 0
                        }
                        val pickerState = rememberPickerState(
                            initialNumberOfOptions = options.size,
                            initiallySelectedIndex = initialIdx,
                            shouldRepeatOptions = false,
                        )
                        LaunchedEffect(pickerState.selectedOptionIndex) {
                            options.getOrNull(pickerState.selectedOptionIndex)?.let { weight = it }
                        }
                        Picker(
                            state = pickerState,
                            contentDescription = { "Selector de peso en kg" },
                            rotaryScrollableBehavior = PickerDefaults.rotarySnapBehavior(pickerState),
                            modifier = Modifier
                                .fillMaxSize()
                                .focusRequester(focusRequester),
                        ) { index ->
                            val selected = index == pickerState.selectedOptionIndex
                            val value = options.getOrElse(index) { 0.0 }
                            Text(
                                text = if (selected) PolarFormat.kg(value, 1) else PolarFormat.kg(value, 1).removeSuffix(" kg"),
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = if (selected) 24.sp else 15.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = if (selected) PolarColors.Ink else PolarColors.InkMuted.copy(alpha = 0.55f),
                                textAlign = TextAlign.Center,
                            )
                        }
                    }

                    EditorTab.REPS -> {
                        val maxVal = if (tracking == "time") 180 else 100
                        val options = remember(maxVal) { (0..maxVal).toList() }
                        val currentVal = if (unilateral) {
                            if (editLeftSide) repsL else repsR
                        } else {
                            reps
                        }
                        val initialIdx = currentVal.coerceIn(0, maxVal)
                        val pickerState = rememberPickerState(
                            initialNumberOfOptions = options.size,
                            initiallySelectedIndex = initialIdx,
                            shouldRepeatOptions = false,
                        )
                        LaunchedEffect(pickerState.selectedOptionIndex, editLeftSide, unilateral) {
                            val chosen = options.getOrElse(pickerState.selectedOptionIndex) { 0 }
                            if (unilateral) {
                                if (editLeftSide) repsL = chosen else repsR = chosen
                                reps = (repsL + repsR + 1) / 2
                            } else {
                                reps = chosen
                            }
                        }
                        Picker(
                            state = pickerState,
                            contentDescription = {
                                if (tracking == "time") "Selector de segundos" else "Selector de repeticiones"
                            },
                            rotaryScrollableBehavior = PickerDefaults.rotarySnapBehavior(pickerState),
                            modifier = Modifier
                                .fillMaxSize()
                                .focusRequester(focusRequester),
                        ) { index ->
                            val selected = index == pickerState.selectedOptionIndex
                            val value = options.getOrElse(index) { 0 }
                            val unit = if (tracking == "time") " s" else if (selected) " reps" else ""
                            Text(
                                text = "$value$unit",
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = if (selected) 24.sp else 15.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = if (selected) PolarColors.Ink else PolarColors.InkMuted.copy(alpha = 0.55f),
                                textAlign = TextAlign.Center,
                            )
                        }
                    }

                    EditorTab.RIR -> {
                        val labels = remember { listOf("—", "0", "1", "2", "3", "4", "5", "6") }
                        val initialIdx = rir?.plus(1)?.coerceIn(0, labels.lastIndex) ?: 0
                        val pickerState = rememberPickerState(
                            initialNumberOfOptions = labels.size,
                            initiallySelectedIndex = initialIdx,
                            shouldRepeatOptions = false,
                        )
                        LaunchedEffect(pickerState.selectedOptionIndex) {
                            rir = if (pickerState.selectedOptionIndex == 0) null else pickerState.selectedOptionIndex - 1
                        }
                        Picker(
                            state = pickerState,
                            contentDescription = { "Selector de RIR" },
                            rotaryScrollableBehavior = PickerDefaults.rotarySnapBehavior(pickerState),
                            modifier = Modifier
                                .fillMaxSize()
                                .focusRequester(focusRequester),
                        ) { index ->
                            val selected = index == pickerState.selectedOptionIndex
                            val label = labels.getOrElse(index) { "—" }
                            Text(
                                text = if (selected && index > 0) "RIR $label" else label,
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = if (selected) 23.sp else 15.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = if (selected) PolarColors.Ink else PolarColors.InkMuted.copy(alpha = 0.55f),
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EditorChip(
                    label = "±${PolarFormat.kgCompact(step)}",
                    active = activeTab == EditorTab.WEIGHT,
                ) {
                    val idx = WEIGHT_STEPS.indexOfFirst { kotlin.math.abs(it - step) < 0.01 }
                    step = WEIGHT_STEPS[(idx + 1) % WEIGHT_STEPS.size]
                }
                EditorChip(
                    label = "I/D",
                    active = unilateral,
                ) {
                    unilateral = !unilateral
                    if (unilateral) {
                        repsL = reps
                        repsR = reps
                    }
                }
                EditorChip(
                    label = "${kind.code} ▾",
                    active = kind != SetKind.STANDARD,
                    accentDanger = kind == SetKind.FAILURE,
                ) {
                    kind = kind.next()
                }
            }
        }

        EdgeButton(
            onClick = {
                val saved = initialSet.copy(
                    w = weight,
                    r = if (unilateral) (repsL + repsR + 1) / 2 else reps,
                    rL = if (unilateral) repsL else null,
                    rR = if (unilateral) repsR else null,
                    rir = rir,
                    kind = kind,
                )
                onSave(saved)
            },
            buttonSize = EdgeButtonSize.Small,
            colors = ButtonDefaults.buttonColors(
                containerColor = PolarColors.Accent,
                contentColor = PolarColors.OnAccent,
            ),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = PolarIcons.Check,
                    contentDescription = null,
                    tint = PolarColors.OnAccent,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = "Hecho",
                    style = MaterialTheme.typography.labelLarge,
                    color = PolarColors.OnAccent,
                )
            }
        }
    }
}

@Composable
private fun EditorTabPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(TabShape)
            .background(if (selected) PolarColors.Accent else PolarColors.Surface)
            .border(1.dp, if (selected) PolarColors.Accent else PolarColors.Border, TabShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = if (selected) PolarColors.OnAccent else PolarColors.Ink,
        )
    }
}

@Composable
private fun EditorChip(
    label: String,
    active: Boolean,
    accentDanger: Boolean = false,
    onClick: () -> Unit,
) {
    val bg = when {
        accentDanger -> PolarColors.Danger.copy(alpha = 0.2f)
        active -> PolarColors.Accent.copy(alpha = 0.18f)
        else -> PolarColors.Surface
    }
    val border = when {
        accentDanger -> BorderStroke(1.dp, PolarColors.Danger)
        active -> BorderStroke(1.dp, PolarColors.Accent)
        else -> BorderStroke(1.dp, PolarColors.Border)
    }
    val textColor = when {
        accentDanger -> PolarColors.Danger
        active -> PolarColors.Accent
        else -> PolarColors.Ink
    }

    Box(
        modifier = Modifier
            .clip(ChipShape)
            .background(bg)
            .border(border, ChipShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 5.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = FontWeight.SemiBold,
                fontFeatureSettings = "tnum",
            ),
            color = textColor,
        )
    }
}
