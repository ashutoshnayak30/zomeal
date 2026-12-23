package com.zomeal.provider

import android.graphics.BitmapRegionDecoder
import android.graphics.Rect
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalContext

// Decode only the illustration at native resolution. Labels and totals are live Compose text.
@Composable
internal fun PartnerCardArt(wallet: Boolean, modifier: Modifier) {
    val resources = LocalContext.current.resources
    val art = remember(resources, wallet) {
        val id = if(wallet) R.drawable.partner_funds else R.drawable.partner_meals
        val area = if(wallet) Rect(281,128,493,306) else Rect(447,249,855,529)
        resources.openRawResource(id).use { stream ->
            @Suppress("DEPRECATION")
            val decoder = requireNotNull(BitmapRegionDecoder.newInstance(stream, false))
            try { requireNotNull(decoder.decodeRegion(area,null)).asImageBitmap() }
            finally { decoder.recycle() }
        }
    }
    Image(art,null,modifier.graphicsLayer { compositingStrategy=CompositingStrategy.Offscreen }
        .drawWithCache {
            val fade=Brush.horizontalGradient(0f to Color.Transparent, .095f to Color.Black, .96f to Color.Black, 1f to Color.Transparent)
            val top=Brush.verticalGradient(0f to Color.Transparent, .08f to Color.Black, .97f to Color.Black, 1f to Color.Transparent)
            onDrawWithContent {
                drawContent()
                drawRect(fade,blendMode=BlendMode.DstIn)
                drawRect(top,blendMode=BlendMode.DstIn)
            }
        })
}
