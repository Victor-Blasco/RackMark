package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.itemsIndexed
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons

private val PickerRowShape = RoundedCornerShape(14.dp)
private val DefaultBorder = BorderStroke(1.dp, PolarColors.Border)
private val AccentBorder = BorderStroke(1.dp, PolarColors.Accent)
private val DangerBorder = BorderStroke(1.dp, PolarColors.Danger.copy(alpha = 0.75f))
private val PickerPadding = PaddingValues(top = 38.dp, bottom = 46.dp, start = 16.dp, end = 16.dp)

/** Overlay para vincular, visitar o desvincular la superserie del ejercicio activo. */
@Composable
fun SupersetPickerScreen(
    session: LiveSessionState,
    currentExIdx: Int,
    onLink: (Int) -> Unit,
    onGoToPartner: (Int) -> Unit,
    onUnlink: () -> Unit,
) {
    val currentEx = session.exercises.getOrNull(currentExIdx) ?: return
    val partnerIdx = LiveWorkoutEngine.findSupersetPartnerIdx(session.exercises, currentExIdx)
    val partnerEx = session.exercises.getOrNull(partnerIdx)
    val candidates = session.exercises.mapIndexedNotNull { idx, ex ->
        if (idx == currentExIdx) null else idx to ex
    }
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    ScreenScaffold(
        scrollState = listState,
        contentPadding = PickerPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            item(key = "header") {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Superserie",
                        style = MaterialTheme.typography.titleMedium,
                        color = PolarColors.Ink,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        text = currentEx.name,
                        style = MaterialTheme.typography.bodySmall,
                        color = PolarColors.InkMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 8.dp),
                    )
                }
            }

            if (partnerEx != null && partnerIdx >= 0) {
                item(key = "go-partner") {
                    PolarPillButton(
                        onClick = { onGoToPartner(partnerIdx) },
                        containerColor = PolarColors.Accent,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(36.dp),
                    ) {
                        Text(
                            text = "Ir a ${partnerEx.name}",
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.sp),
                            color = PolarColors.OnAccent,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                item(key = "unlink") {
                    PolarPillButton(
                        onClick = onUnlink,
                        containerColor = PolarColors.Surface,
                        border = DangerBorder,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(34.dp),
                    ) {
                        Text(
                            text = "Desvincular superserie",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            ),
                            color = PolarColors.Danger,
                            maxLines = 1,
                        )
                    }
                }
            }

            itemsIndexed(candidates, key = { _, item -> "cand-${item.first}-${item.second.name}" }) { _, (idx, ex) ->
                val isPartner = idx == partnerIdx
                val hasOtherLink = ex.supersetId != null && !isPartner
                Button(
                    onClick = { onLink(idx) },
                    transformation = SurfaceTransformation(transformationSpec),
                    border = if (isPartner) AccentBorder else DefaultBorder,
                    shape = PickerRowShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = ex.name,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = PolarColors.Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${ex.doneSetsCount}/${ex.sets.size}" +
                                    when {
                                        isPartner -> " · Vinculado"
                                        hasOtherLink -> " · SS"
                                        else -> ""
                                    },
                                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                                color = if (isPartner || hasOtherLink) PolarColors.Accent else PolarColors.InkMuted,
                                maxLines = 1,
                            )
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Icon(
                            imageVector = if (isPartner) PolarIcons.Check else PolarIcons.Link,
                            contentDescription = null,
                            tint = if (isPartner) PolarColors.Accent else PolarColors.InkMuted,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }
        }
    }
}
