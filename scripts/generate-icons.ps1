param()

$assetsDir = Join-Path $PSScriptRoot "..\desktop\assets"
if (!(Test-Path $assetsDir)) {
    New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null
}

Add-Type -AssemblyName System.Drawing

$size = 256
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

# Background rounded rect with dark royal gradient
$rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 15, 23, 42)), ([System.Drawing.Color]::FromArgb(255, 30, 41, 59)), 45.0
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$radius = 48
$d = $radius * 2
$path.AddArc(0, 0, $d, $d, 180, 90)
$path.AddArc($size - $d, 0, $d, $d, 270, 90)
$path.AddArc($size - $d, $size - $d, $d, $d, 0, 90)
$path.AddArc(0, $size - $d, $d, $d, 90, 90)
$path.CloseFigure()
$g.FillPath($bgBrush, $path)

# Gold border
$borderPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(200, 212, 175, 55)), 4
$g.DrawPath($borderPen, $path)

# Triangles of diamond
$pCenter = New-Object System.Drawing.PointF 128, 125
$pBottom = New-Object System.Drawing.PointF 128, 205
$pTopL = New-Object System.Drawing.PointF 80, 85
$pTopR = New-Object System.Drawing.PointF 176, 85
$pMidL = New-Object System.Drawing.PointF 46, 125
$pMidR = New-Object System.Drawing.PointF 210, 125

$goldBrush1 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(240, 245, 158, 11))
$goldBrush2 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 251, 191, 36))
$goldBrush3 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(220, 217, 119, 6))

$g.FillPolygon($goldBrush1, @($pTopL, $pTopR, $pCenter))
$g.FillPolygon($goldBrush2, @($pTopL, $pCenter, $pMidL))
$g.FillPolygon($goldBrush3, @($pTopR, $pMidR, $pCenter))
$g.FillPolygon($goldBrush2, @($pMidL, $pCenter, $pBottom))
$g.FillPolygon($goldBrush1, @($pMidR, $pCenter, $pBottom))

$penGold = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 254, 243, 199)), 3
$g.DrawPolygon($penGold, @($pTopL, $pTopR, $pMidR, $pBottom, $pMidL))
$g.DrawLine($penGold, $pTopL, $pCenter)
$g.DrawLine($penGold, $pTopR, $pCenter)
$g.DrawLine($penGold, $pMidL, $pCenter)
$g.DrawLine($penGold, $pMidR, $pCenter)
$g.DrawLine($penGold, $pCenter, $pBottom)

$g.Flush()

# Save PNG
$pngPath = Join-Path $assetsDir "icon.png"
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)

# Convert to ICO
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $ms.ToArray()
$ms.Close()

$icoPath = Join-Path $assetsDir "icon.ico"
$icoFs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter $icoFs
# ICONDIR
$bw.Write([UInt16]0) # Reserved
$bw.Write([UInt16]1) # Type 1 = ICO
$bw.Write([UInt16]1) # Count = 1
# ICONDIRENTRY
$bw.Write([Byte]0)   # Width (0 = 256)
$bw.Write([Byte]0)   # Height (0 = 256)
$bw.Write([Byte]0)   # Colors
$bw.Write([Byte]0)   # Reserved
$bw.Write([UInt16]1) # Planes
$bw.Write([UInt16]32)# BitCount
$bw.Write([UInt32]$pngBytes.Length) # Image size
$bw.Write([UInt32]22) # Image offset (6 + 16 = 22)
# Image data
$bw.Write($pngBytes)
$bw.Flush()
$icoFs.Close()

# Also copy icon to vendor-generator public
$vendorPublic = Join-Path $PSScriptRoot "..\tools\vendor-generator\public\icon.png"
Copy-Item $pngPath $vendorPublic -Force

Write-Output "Icons generated successfully: $pngPath and $icoPath"

