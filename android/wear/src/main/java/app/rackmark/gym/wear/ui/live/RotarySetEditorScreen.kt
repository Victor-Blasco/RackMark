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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

/** Pestaña inicial editable dentro de `RotarySetEditorScreen`. */
enum class SetEditorTab { WEIGHT, REPS, RIR }

private val WEIGHT_STEPS = listOf(2.5, 1.0, 0.5, 5.0)
private val TabShape = RoundedCornerShape(50)
private val ChipShape = RoundedCornerShape(10.dp)
private val StepperBorder = BorderStroke(1.dp, PolarColors.Border)

/** Wear 06 — Editor con bisel rotatorio (`Peso | Reps | RIR`), botones `-`/`+` táctiles y pill `Hecho`. */
@Composable
fun RotarySetEditorScreen(
    initialSet: LiveSet,
    initialStep: Double,
    tracking: String,
    unilateralDefault: Boolean,
    headerText: String,
    initialTab: SetEditorTab = SetEditorTab.WEIGHT,
    onDeleteSet: (() -> Unit)? = null,
    onSave: (LiveSet) -> Unit,
) {
    val isDrop = initialSet.kind == SetKind.DROP
    val displayHeader = if (isDrop) {
        if (headerText.isBlank()) SetKind.DROP.badgeLabel else "${SetKind.DROP.badgeLabel} · $headerText"
    } else {
        headerText
    }
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }
    var step by remember {
        mutableDoubleStateOf(
            WEIGHT_STEPS.firstOrNull { abs(it - initialStep) < 0.01 } ?: 2.5,
        )
    }
    var weight by remember { mutableDoubleStateOf(initialSet.w) }
    var reps by remember { mutableIntStateOf(initialSet.r.coerceIn(0, 120)) }
    var repsL by remember { mutableIntStateOf(initialSet.rL ?: initialSet.r.coerceIn(0, 120)) }
    var repsR by remember { mutableIntStateOf(initialSet.rR ?: initialSet.r.coerceIn(0, 120)) }
    var unilateral by remember { mutableStateOf(unilateralDefault || (initialSet.rL != null && initialSet.rR != null)) }
    var editLeftSide by remember { mutableStateOf(true) }
    var rir by remember { mutableStateOf(initialSet.rir) }
    var kind by remember { mutableStateOf(initialSet.kind) }

    val focusRequester = remember { FocusRequester() }
    val scope = rememberCoroutineScope()

    val pickerKey = when (activeTab) {
        SetEditorTab.WEIGHT -> "w-$step"
        SetEditorTab.REPS -> "r-$unilateral-$editLeftSide-$tracking"
        SetEditorTab.RIR -> "rir"
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(top = 26.dp, bottom = 14.dp, start = 14.dp, end = 14.dp),
    ) {
        Text(
            text = displayHeader,
            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
            color = if (isDrop) PolarColors.Accent else PolarColors.InkMuted,
            maxLines = 1,
        )
        Spacer(modifier = Modifier.height(5.dp))

        Row(
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            EditorTabPill("Peso", activeTab == SetEditorTab.WEIGHT) { activeTab = SetEditorTab.WEIGHT }
            EditorTabPill(
                if (tracking == "time") "Seg" else "Reps",
                activeTab == SetEditorTab.REPS,
            ) { activeTab = SetEditorTab.REPS }
            EditorTabPill("RIR", activeTab == SetEditorTab.RIR) { activeTab = SetEditorTab.RIR }
        }

        if (activeTab == SetEditorTab.REPS && unilateral) {
            Spacer(modifier = Modifier.height(4.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                EditorTabPill("I: $repsL", editLeftSide) { editLeftSide = true }
                EditorTabPill("D: $repsR", !editLeftSide) { editLeftSide = false }
            }
        }

        key(pickerKey) {
            val weightOptions = remember(step) {
                val maxKg = when {
                    step <= 0.5 -> 100.0
                    step <= 1.0 -> 180.0
                    else -> 250.0
                }
                val maxCount = (maxKg / step).roundToInt().coerceAtLeast(1)
                List(maxCount + 1) { idx -> (idx * step * 100.0).roundToInt() / 100.0 }
            }
            val repsMax = if (tracking == "time") 180 else 100
            val rirLabels = remember { listOf("—", "0", "1", "2", "3", "4", "5", "6") }

            val optionsCount = when (activeTab) {
                SetEditorTab.WEIGHT -> weightOptions.size
                SetEditorTab.REPS -> repsMax + 1
                SetEditorTab.RIR -> rirLabels.size
            }
            val initialIdx = remember {
                when (activeTab) {
                    SetEditorTab.WEIGHT -> weightOptions.indices.minByOrNull { abs(weightOptions[it] - weight) } ?: 0
                    SetEditorTab.REPS -> (if (unilateral) (if (editLeftSide) repsL else repsR) else reps).coerceIn(0, repsMax)
                    SetEditorTab.RIR -> rir?.plus(1)?.coerceIn(0, rirLabels.lastIndex) ?: 0
                }
            }

            val pickerState = rememberPickerState(
                initialNumberOfOptions = optionsCount,
                initiallySelectedIndex = initialIdx,
                shouldRepeatOptions = false,
            )

            LaunchedEffect(Unit) {
                runCatching { focusRequester.requestFocus() }
            }

            LaunchedEffect(pickerState.selectedOptionIndex) {
                val idx = pickerState.selectedOptionIndex
                when (activeTab) {
                    SetEditorTab.WEIGHT -> weightOptions.getOrNull(idx)?.let { weight = it }
                    SetEditorTab.REPS -> {
                        val chosen = idx.coerceIn(0, repsMax)
                        if (unilateral) {
                            if (editLeftSide) repsL = chosen else repsR = chosen
                            reps = (repsL + repsR + 1) / 2
                        } else {
                            reps = chosen
                        }
                    }
                    SetEditorTab.RIR -> rir = if (idx == 0) null else idx - 1
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp),
            ) {
                StepperCircleButton(label = "−") {
                    val target = (pickerState.selectedOptionIndex - 1).coerceAtLeast(0)
                    scope.launch { pickerState.animateScrollToOption(target) }
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxSize(),
                ) {
                    Picker(
                        state = pickerState,
                        contentDescription = {
                            when (activeTab) {
                                SetEditorTab.WEIGHT -> "Selector de peso en kg"
                                SetEditorTab.REPS -> if (tracking == "time") "Selector de segundos" else "Selector de repeticiones"
                                SetEditorTab.RIR -> "Selector de RIR"
                            }
                        },
                        verticalSpacing = 2.dp,
                        gradientRatio = 0.22f,
                        gradientColor = PolarColors.Background,
                        rotaryScrollableBehavior = PickerDefaults.rotarySnapBehavior(pickerState),
                        modifier = Modifier
                            .fillMaxSize()
                            .focusRequester(focusRequester),
                    ) { index ->
                        val selected = index == pickerState.selectedOptionIndex
                        val label = when (activeTab) {
                            SetEditorTab.WEIGHT -> {
                                val v = weightOptions.getOrElse(index) { 0.0 }
                                if (selected) PolarFormat.kgCompact(v) else PolarFormat.kgCompact(v).removeSuffix(" kg")
                            }
                            SetEditorTab.REPS -> {
                                val unit = if (tracking == "time") " s" else ""
                                "$index$unit"
                            }
                            SetEditorTab.RIR -> {
                                val l = rirLabels.getOrElse(index) { "—" }
                                if (selected && index > 0) "RIR $l" else l
                            }
                        }
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.height(28.dp),
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = if (selected) 22.sp else 14.sp,
                                    lineHeight = 24.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = if (selected) PolarColors.Ink else PolarColors.InkMuted.copy(alpha = 0.85f),
                                textAlign = TextAlign.Center,
                                maxLines = 1,
                            )
                        }
                    }
                }

                StepperCircleButton(label = "+") {
                    val target = (pickerState.selectedOptionIndex + 1).coerceAtMost(optionsCount - 1)
                    scope.launch { pickerState.animateScrollToOption(target) }
                }
            }
        }

        Row(
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            EditorChip(
                label = "±${PolarFormat.kgCompact(step).removeSuffix(" kg")}",
                activeColor = if (activeTab == SetEditorTab.WEIGHT) PolarColors.Accent else null,
            ) {
                val idx = WEIGHT_STEPS.indexOfFirst { abs(it - step) < 0.01 }
                step = WEIGHT_STEPS[(idx + 1) % WEIGHT_STEPS.size]
            }
            EditorChip(
                label = "I/D",
                activeColor = if (unilateral) PolarColors.Accent else null,
            ) {
                unilateral = !unilateral
                if (unilateral) {
                    repsL = reps
                    repsR = reps
                }
            }
            if (isDrop) {
                if (onDeleteSet != null) {
                    EditorChip(
                        label = "Quitar",
                        activeColor = PolarColors.Danger,
                        onClick = onDeleteSet,
                    )
                } else {
                    EditorChip(
                        label = SetKind.DROP.badgeLabel,
                        activeColor = PolarColors.Accent,
                        onClick = {},
                    )
                }
            } else {
                EditorChip(
                    label = "${kind.shortLabel} ▾",
                    activeColor = setKindColor(kind).takeIf { kind != SetKind.STANDARD },
                ) {
                    kind = kind.next()
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        PolarPillButton(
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
            containerColor = PolarColors.Accent,
            modifier = Modifier
                .fillMaxWidth(0.68f)
                .height(36.dp),
        ) {
            Icon(
                imageVector = PolarIcons.Check,
                contentDescription = null,
                tint = PolarColors.OnAccent,
                modifier = Modifier.size(16.dp),
            )
            Spacer(modifier = Modifier.width(5.dp))
            Text(
                text = "Hecho",
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                color = PolarColors.OnAccent,
            )
        }
    }
}

@Composable
private fun StepperCircleButton(
    label: String,
    onClick: () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .background(PolarColors.Surface)
            .border(StepperBorder, CircleShape)
            .clickable(onClick = onClick),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.titleLarge.copy(
                fontSize = 18.sp,
                lineHeight = 20.sp,
                fontWeight = FontWeight.Bold,
            ),
            color = PolarColors.Ink,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun EditorTabPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .height(26.dp)
            .clip(TabShape)
            .background(if (selected) PolarColors.Accent else PolarColors.Surface)
            .border(1.dp, if (selected) PolarColors.Accent else PolarColors.Border, TabShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
            ),
            color = if (selected) PolarColors.OnAccent else PolarColors.Ink,
            maxLines = 1,
        )
    }
}

@Composable
private fun EditorChip(
    label: String,
    activeColor: androidx.compose.ui.graphics.Color? = null,
    onClick: () -> Unit,
) {
    val bg = activeColor?.copy(alpha = 0.16f) ?: PolarColors.Surface
    val border = BorderStroke(1.dp, activeColor?.copy(alpha = 0.7f) ?: PolarColors.Border)
    val textColor = activeColor ?: PolarColors.Ink

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .height(28.dp)
            .clip(ChipShape)
            .background(bg)
            .border(border, ChipShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                fontFeatureSettings = "tnum",
            ),
            color = textColor,
            maxLines = 1,
        )
    }
}
