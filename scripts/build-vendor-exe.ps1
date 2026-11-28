param()

$root = $PSScriptRoot | Split-Path -Parent
$outputExe = Join-Path $root "release\JewelSuite-Vendor-License-Generator.exe"
$iconPath = Join-Path $root "desktop\assets\icon.ico"

# Close any running instance of JewelSuite-Vendor-License-Generator
Get-Process -Name "JewelSuite-Vendor-License-Generator" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$csharpSource = @'
using System;
using System.Drawing;
using System.IO;
using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace JewelSuite.Vendor
{
    public static class Ed25519Signer
    {
        static readonly BigInteger P = (BigInteger.One << 255) - 19;
        static readonly BigInteger L = (BigInteger.One << 252) + BigInteger.Parse("27742317777372353535851937790883648493");
        static readonly BigInteger D = Mod(-121665 * ModInverse(121666, P), P);
        static readonly BigInteger Bx = BigInteger.Parse("15112221349535400772501151409588531511454012693041857206046113283949847762202");
        static readonly BigInteger By = BigInteger.Parse("46316835694926478169428394003475163141307993866256225615783033603165251855960");

        static BigInteger Mod(BigInteger a, BigInteger m)
        {
            BigInteger r = a % m;
            return r < 0 ? r + m : r;
        }

        static BigInteger ModInverse(BigInteger a, BigInteger m)
        {
            return BigInteger.ModPow(Mod(a, m), m - 2, m);
        }

        static void PointAdd(BigInteger x1, BigInteger y1, BigInteger x2, BigInteger y2, out BigInteger x3, out BigInteger y3)
        {
            BigInteger x1x2 = Mod(x1 * x2, P);
            BigInteger y1y2 = Mod(y1 * y2, P);
            BigInteger dxxyy = Mod(D * Mod(x1x2 * y1y2, P), P);
            x3 = Mod(Mod(x1 * y2 + x2 * y1, P) * ModInverse(1 + dxxyy, P), P);
            y3 = Mod(Mod(y1y2 + x1x2, P) * ModInverse(1 - dxxyy, P), P);
        }

        static void ScalarMult(BigInteger k, out BigInteger rx, out BigInteger ry)
        {
            rx = BigInteger.Zero;
            ry = BigInteger.One;
            BigInteger bx = Bx, by = By;
            while (k > 0)
            {
                if ((k & 1) == 1) PointAdd(rx, ry, bx, by, out rx, out ry);
                PointAdd(bx, by, bx, by, out bx, out by);
                k >>= 1;
            }
        }

        static byte[] EncodePoint(BigInteger x, BigInteger y)
        {
            byte[] yBytes = y.ToByteArray();
            byte[] res = new byte[32];
            Array.Copy(yBytes, 0, res, 0, Math.Min(32, yBytes.Length));
            if ((x & 1) == 1) res[31] |= 0x80;
            return res;
        }

        static BigInteger FromLittleEndianUnsigned(byte[] bytes)
        {
            byte[] tmp = new byte[bytes.Length + 1];
            Array.Copy(bytes, tmp, bytes.Length);
            return new BigInteger(tmp);
        }

        public static string SignBase64(byte[] seed32, byte[] pub32, byte[] message)
        {
            using (SHA512 sha = SHA512.Create())
            {
                byte[] h = sha.ComputeHash(seed32);
                h[0] &= 248;
                h[31] &= 63;
                h[31] |= 64;
                byte[] aBytes = new byte[32];
                Array.Copy(h, 0, aBytes, 0, 32);
                BigInteger a = FromLittleEndianUnsigned(aBytes);

                byte[] prefixAndMsg = new byte[32 + message.Length];
                Array.Copy(h, 32, prefixAndMsg, 0, 32);
                Array.Copy(message, 0, prefixAndMsg, 32, message.Length);
                byte[] rHash = sha.ComputeHash(prefixAndMsg);
                BigInteger r = Mod(FromLittleEndianUnsigned(rHash), L);

                BigInteger rx, ry;
                ScalarMult(r, out rx, out ry);
                byte[] R = EncodePoint(rx, ry);

                byte[] kInput = new byte[64 + message.Length];
                Array.Copy(R, 0, kInput, 0, 32);
                Array.Copy(pub32, 0, kInput, 32, 32);
                Array.Copy(message, 0, kInput, 64, message.Length);
                byte[] kHash = sha.ComputeHash(kInput);
                BigInteger k = Mod(FromLittleEndianUnsigned(kHash), L);

                BigInteger S = Mod(r + k * a, L);
                byte[] sBytes = S.ToByteArray();
                byte[] sig = new byte[64];
                Array.Copy(R, 0, sig, 0, 32);
                Array.Copy(sBytes, 0, sig, 32, Math.Min(32, sBytes.Length));
                return Convert.ToBase64String(sig);
            }
        }
    }

    public class VendorGeneratorForm : Form
    {
        private TextBox txtHwid;
        private Label lblReqStatus;
        private TextBox txtCustomerId;
        private TextBox txtBusinessName;
        private TextBox txtContactInfo;
        private NumericUpDown numDays;
        private TextBox txtReceipt;
        private Button btnGenerate;
        private Label lblBanner;
        private Button[] presetButtons;

        private static readonly byte[] Seed32;
        private static readonly byte[] Pub32;

        static VendorGeneratorForm()
        {
            byte[] privDer = Convert.FromBase64String("MC4CAQAwBQYDK2VwBCIEIEUw06gbS+xU37rhw5+OR4PSf04b3YuZk/t456HGQABm");
            byte[] pubDer = Convert.FromBase64String("MCowBQYDK2VwAyEAyBTwG8fHyfS3Y30uGq7Yga++PlBagVqSWiY3wG+xvck=");
            Seed32 = new byte[32];
            Pub32 = new byte[32];
            Array.Copy(privDer, 16, Seed32, 0, 32);
            Array.Copy(pubDer, 12, Pub32, 0, 32);
        }

        public VendorGeneratorForm()
        {
            this.Text = "Jewel Suite ERP — Native Offline License Generator";
            this.Size = new Size(920, 740);
            this.MinimumSize = new Size(760, 660);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = Color.FromArgb(241, 245, 249);
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            try
            {
                this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            BuildResponsiveUI();
        }

        private void BuildResponsiveUI()
        {
            // Main outer TableLayoutPanel (100% responsive on resize & maximize)
            TableLayoutPanel rootLayout = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 6,
                BackColor = Color.FromArgb(241, 245, 249),
                Padding = new Padding(0)
            };
            rootLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 74f));   // Row 0: Top Header
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 132f));  // Row 1: Step 1 Card
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 228f));  // Row 2: Step 2 Card
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 58f));   // Row 3: Generate Button
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28f));   // Row 4: Status Banner
            rootLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));   // Row 5: Receipt Box (Expands vertically!)

            // ---------------- ROW 0: HEADER ----------------
            Panel headerPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(15, 23, 42),
                Margin = new Padding(0)
            };

            Label lblTitle = new Label
            {
                Text = "JEWEL SUITE — CUSTOMER LICENSE GENERATOR",
                Font = new Font("Segoe UI", 14f, FontStyle.Bold),
                ForeColor = Color.FromArgb(253, 224, 71),
                Location = new Point(24, 12),
                AutoSize = true
            };

            Label lblSub = new Label
            {
                Text = "Native Standalone Windows Desktop App • Built-in Ed25519 Signing Authority • 1 License = 1 PC",
                Font = new Font("Segoe UI", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(24, 41),
                AutoSize = true
            };

            Label lblBadge = new Label
            {
                Text = "✓ AUTHORITY ACTIVE",
                Font = new Font("Segoe UI", 9f, FontStyle.Bold),
                ForeColor = Color.FromArgb(110, 231, 183),
                BackColor = Color.FromArgb(6, 78, 59),
                AutoSize = true,
                Padding = new Padding(10, 5, 10, 5),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Location = new Point(headerPanel.Width - 190, 22)
            };

            headerPanel.Controls.Add(lblTitle);
            headerPanel.Controls.Add(lblSub);
            headerPanel.Controls.Add(lblBadge);
            rootLayout.Controls.Add(headerPanel, 0, 0);

            // ---------------- ROW 1: STEP 1 CARD ----------------
            GroupBox grpStep1 = new GroupBox
            {
                Text = "  Step 1 • Customer Computer Hardware ID (.jsreq)  ",
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                BackColor = Color.White,
                Dock = DockStyle.Fill,
                Margin = new Padding(20, 14, 20, 6),
                Padding = new Padding(14, 10, 14, 8)
            };

            TableLayoutPanel step1Grid = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 2,
                RowCount = 2
            };
            step1Grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 270f));
            step1Grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            step1Grid.RowStyles.Add(new RowStyle(SizeType.Absolute, 52f));
            step1Grid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Button btnBrowseReq = new Button
            {
                Text = "📂 Browse Customer .jsreq File...",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                BackColor = Color.FromArgb(254, 243, 199),
                ForeColor = Color.FromArgb(146, 64, 14),
                FlatStyle = FlatStyle.Flat,
                Dock = DockStyle.Fill,
                Margin = new Padding(4, 10, 14, 4),
                Cursor = Cursors.Hand
            };
            btnBrowseReq.FlatAppearance.BorderColor = Color.FromArgb(251, 191, 36);
            btnBrowseReq.Click += OnBrowseReqClick;

            Panel hwidInputPanel = new Panel { Dock = DockStyle.Fill, Margin = new Padding(0) };
            Label lblHwidCaption = new Label
            {
                Text = "Or Paste Customer Hardware Fingerprint (JS-HWID-...):",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(71, 85, 105),
                Dock = DockStyle.Top,
                Height = 18
            };
            txtHwid = new TextBox
            {
                Font = new Font("Consolas", 13f, FontStyle.Bold),
                ForeColor = Color.FromArgb(146, 64, 14),
                BackColor = Color.FromArgb(255, 251, 235),
                Dock = DockStyle.Top,
                Text = "JS-HWID-808A-2753-CB23-B9A7"
            };
            hwidInputPanel.Controls.Add(txtHwid);
            hwidInputPanel.Controls.Add(lblHwidCaption);

            lblReqStatus = new Label
            {
                Text = "✓ Ready — Select customer's .jsreq file or paste their JS-HWID above.",
                Font = new Font("Segoe UI", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(5, 150, 105),
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleLeft,
                Margin = new Padding(4, 2, 4, 0)
            };

            step1Grid.Controls.Add(btnBrowseReq, 0, 0);
            step1Grid.Controls.Add(hwidInputPanel, 1, 0);
            step1Grid.Controls.Add(lblReqStatus, 0, 1);
            step1Grid.SetColumnSpan(lblReqStatus, 2);

            grpStep1.Controls.Add(step1Grid);
            rootLayout.Controls.Add(grpStep1, 0, 1);

            // ---------------- ROW 2: STEP 2 CARD ----------------
            GroupBox grpStep2 = new GroupBox
            {
                Text = "  Step 2 • Customer Business Details && Custom Validity (Days)  ",
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                BackColor = Color.White,
                Dock = DockStyle.Fill,
                Margin = new Padding(20, 6, 20, 6),
                Padding = new Padding(14, 10, 14, 8)
            };

            TableLayoutPanel step2Outer = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 3
            };
            step2Outer.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            step2Outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 60f));  // Inputs row
            step2Outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 78f));  // Days + Presets row
            step2Outer.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));  // Hint row

            // Row 2A: 3 Responsive Columns for Customer ID, Business Name, Contact
            TableLayoutPanel fieldsRow = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 3,
                RowCount = 1,
                Margin = new Padding(0)
            };
            fieldsRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 24f));
            fieldsRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 44f));
            fieldsRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 32f));
            fieldsRow.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Panel pCust = new Panel { Dock = DockStyle.Fill, Padding = new Padding(0, 0, 12, 0) };
            Label lblCustId = new Label { Text = "Customer ID *", Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(71, 85, 105), Dock = DockStyle.Top, Height = 19 };
            txtCustomerId = new TextBox { Font = new Font("Segoe UI", 10.5f, FontStyle.Regular), Dock = DockStyle.Top, Text = "CUST-0001" };
            pCust.Controls.Add(txtCustomerId);
            pCust.Controls.Add(lblCustId);

            Panel pBiz = new Panel { Dock = DockStyle.Fill, Padding = new Padding(0, 0, 12, 0) };
            Label lblBiz = new Label { Text = "Jewellery Shop / Business Name *", Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(71, 85, 105), Dock = DockStyle.Top, Height = 19 };
            txtBusinessName = new TextBox { Font = new Font("Segoe UI", 10.5f, FontStyle.Regular), Dock = DockStyle.Top, Text = "Shree Ganesh Jewellers" };
            pBiz.Controls.Add(txtBusinessName);
            pBiz.Controls.Add(lblBiz);

            Panel pContact = new Panel { Dock = DockStyle.Fill, Padding = new Padding(0) };
            Label lblContact = new Label { Text = "Contact Person && Phone", Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(71, 85, 105), Dock = DockStyle.Top, Height = 19 };
            txtContactInfo = new TextBox { Font = new Font("Segoe UI", 10.5f, FontStyle.Regular), Dock = DockStyle.Top, Text = "" };
            pContact.Controls.Add(txtContactInfo);
            pContact.Controls.Add(lblContact);

            fieldsRow.Controls.Add(pCust, 0, 0);
            fieldsRow.Controls.Add(pBiz, 1, 0);
            fieldsRow.Controls.Add(pContact, 2, 0);
            step2Outer.Controls.Add(fieldsRow, 0, 0);

            // Row 2B: Custom Days Input + 8 Equal-Width Responsive Preset Buttons
            TableLayoutPanel daysRow = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 2,
                RowCount = 1,
                Margin = new Padding(0, 4, 0, 0)
            };
            daysRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 165f));
            daysRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            daysRow.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Panel pNumDays = new Panel { Dock = DockStyle.Fill, Padding = new Padding(0, 0, 12, 0) };
            Label lblDays = new Label { Text = "Custom Days *:", Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(15, 23, 42), Dock = DockStyle.Top, Height = 20 };
            numDays = new NumericUpDown
            {
                Font = new Font("Consolas", 13f, FontStyle.Bold),
                Minimum = 1,
                Maximum = 36500,
                Value = 7,
                Dock = DockStyle.Top
            };
            pNumDays.Controls.Add(numDays);
            pNumDays.Controls.Add(lblDays);

            TableLayoutPanel pPresetsWrap = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 2,
                Margin = new Padding(0)
            };
            pPresetsWrap.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            pPresetsWrap.RowStyles.Add(new RowStyle(SizeType.Absolute, 20f));
            pPresetsWrap.RowStyles.Add(new RowStyle(SizeType.Absolute, 42f));

            Label lblQuick = new Label
            {
                Text = "Quick Duration Presets (Click to Select):",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(71, 85, 105),
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.TopLeft
            };

            TableLayoutPanel presetsGrid = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 8,
                RowCount = 1,
                Margin = new Padding(0)
            };
            presetsGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            for (int c = 0; c < 8; c++)
            {
                presetsGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 12.5f));
            }

            int[] presets = new int[] { 1, 7, 15, 30, 90, 180, 365, 730 };
            string[] labels = new string[] { "1 Day", "7 Days", "15 Days", "30 Days", "90 Days", "180 Days", "365 Days", "730 Days" };
            presetButtons = new Button[presets.Length];

            for (int i = 0; i < presets.Length; i++)
            {
                int dVal = presets[i];
                Button b = new Button
                {
                    Text = labels[i],
                    Tag = dVal,
                    Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                    FlatStyle = FlatStyle.Flat,
                    Dock = DockStyle.Fill,
                    TextAlign = ContentAlignment.MiddleCenter,
                    Margin = new Padding(2, 0, 2, 2),
                    Cursor = Cursors.Hand
                };
                b.Click += (s, e) =>
                {
                    numDays.Value = dVal;
                    HighlightPresetButtons(dVal);
                };
                presetButtons[i] = b;
                presetsGrid.Controls.Add(b, i, 0);
            }

            numDays.ValueChanged += (s, e) => HighlightPresetButtons((int)numDays.Value);
            HighlightPresetButtons(7);

            pPresetsWrap.Controls.Add(lblQuick, 0, 0);
            pPresetsWrap.Controls.Add(presetsGrid, 0, 1);

            daysRow.Controls.Add(pNumDays, 0, 0);
            daysRow.Controls.Add(pPresetsWrap, 1, 0);
            step2Outer.Controls.Add(daysRow, 0, 1);

            Label lblHint = new Label
            {
                Text = "Tip: Type any number of days (e.g. 3, 7, 15, 45, 365) or click a preset button above.",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleLeft
            };
            step2Outer.Controls.Add(lblHint, 0, 2);

            grpStep2.Controls.Add(step2Outer);
            rootLayout.Controls.Add(grpStep2, 0, 2);

            // ---------------- ROW 3: GENERATE BUTTON ----------------
            btnGenerate = new Button
            {
                Text = "🔐 Digitally Sign && Save Customer License (.jslic)...",
                Font = new Font("Segoe UI", 11.5f, FontStyle.Bold),
                BackColor = Color.FromArgb(217, 119, 6),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Dock = DockStyle.Fill,
                Margin = new Padding(20, 6, 20, 4),
                Cursor = Cursors.Hand
            };
            btnGenerate.FlatAppearance.BorderColor = Color.FromArgb(180, 83, 9);
            btnGenerate.Click += OnGenerateClick;
            rootLayout.Controls.Add(btnGenerate, 0, 3);

            // ---------------- ROW 4: STATUS BANNER ----------------
            lblBanner = new Label
            {
                Text = "Ready to generate hardware-locked .jslic customer license.",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(5, 150, 105),
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleLeft,
                Margin = new Padding(22, 0, 22, 0)
            };
            rootLayout.Controls.Add(lblBanner, 0, 4);

            // ---------------- ROW 5: RECEIPT BOX (EXPANDS ON MAXIMIZE) ----------------
            txtReceipt = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Font = new Font("Consolas", 10f, FontStyle.Regular),
                BackColor = Color.FromArgb(15, 23, 42),
                ForeColor = Color.FromArgb(226, 232, 240),
                Dock = DockStyle.Fill,
                Margin = new Padding(20, 4, 20, 20),
                Text = "Official License Receipt will appear here after signing..."
            };
            rootLayout.Controls.Add(txtReceipt, 0, 5);

            this.Controls.Add(rootLayout);
        }

        private void HighlightPresetButtons(int activeDays)
        {
            if (presetButtons == null) return;
            foreach (Button b in presetButtons)
            {
                if (b == null) continue;
                int btnDays = (int)b.Tag;
                if (btnDays == activeDays)
                {
                    b.BackColor = Color.FromArgb(254, 243, 199);
                    b.ForeColor = Color.FromArgb(180, 83, 9);
                    b.FlatAppearance.BorderColor = Color.FromArgb(217, 119, 6);
                }
                else
                {
                    b.BackColor = Color.FromArgb(241, 245, 249);
                    b.ForeColor = Color.FromArgb(15, 23, 42);
                    b.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
                }
            }
        }

        private void OnBrowseReqClick(object sender, EventArgs e)
        {
            using (OpenFileDialog ofd = new OpenFileDialog())
            {
                ofd.Title = "Select Customer Device Request (.jsreq)";
                ofd.Filter = "Jewel Suite Device Request (*.jsreq;*.json)|*.jsreq;*.json|All Files (*.*)|*.*";
                if (ofd.ShowDialog(this) == DialogResult.OK)
                {
                    try
                    {
                        string content = File.ReadAllText(ofd.FileName, Encoding.UTF8).TrimStart('\uFEFF').Trim();
                        Match m = Regex.Match(content, "\"fingerprint\"\\s*:\\s*\"([^\"]+)\"");
                        if (!m.Success)
                        {
                            MessageBox.Show(this, "Invalid .jsreq file: missing hardware fingerprint.", "Invalid File", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            return;
                        }
                        txtHwid.Text = m.Groups[1].Value.Trim().ToUpperInvariant();
                        Match mMachine = Regex.Match(content, "\"machine_name\"\\s*:\\s*\"([^\"]+)\"");
                        string machine = mMachine.Success ? mMachine.Groups[1].Value : "Customer PC";
                        lblReqStatus.ForeColor = Color.FromArgb(5, 150, 105);
                        lblReqStatus.Text = "✓ Loaded .jsreq from machine: " + machine + " (" + txtHwid.Text + ")";
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show(this, "Could not read .jsreq file:\n" + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }
                }
            }
        }

        private static string JsonEscape(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n");
        }

        private void OnGenerateClick(object sender, EventArgs e)
        {
            string hwid = txtHwid.Text.Trim().ToUpperInvariant();
            string custId = txtCustomerId.Text.Trim().ToUpperInvariant();
            string bizName = txtBusinessName.Text.Trim();
            string contact = txtContactInfo.Text.Trim();
            int days = (int)numDays.Value;

            if (hwid.Length < 6 || string.IsNullOrEmpty(custId) || string.IsNullOrEmpty(bizName))
            {
                MessageBox.Show(this, "Please enter Hardware ID (JS-HWID-...), Customer ID, and Business Name.", "Missing Details", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            DateTime nowUtc = DateTime.UtcNow;
            DateTime expUtc = nowUtc.AddDays(days);
            string validFrom = nowUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
            string validUntil = expUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
            Random rng = new Random();
            string licenseId = "LIC-" + nowUtc.Year + "-" + rng.Next(100000, 999999);

            string vendorCertCanonical =
                "{\"allowed_editions\":[\"STANDARD\",\"PROFESSIONAL\",\"ENTERPRISE\"]," +
                "\"format\":\"JEWEL_SUITE_VENDOR_CERTIFICATE\"," +
                "\"max_license_days\":36500," +
                "\"owner_signature\":\"3zfYIdnawGZHExpNXnKIryYtppMrWeSasp8mRHZT6tvM1+zaoC1UOp3zm/NGfd1oV6B38oWi75lf1CyEMHaDCg==\"," +
                "\"valid_from\":\"2026-11-14T10:58:08.838Z\"," +
                "\"valid_until\":\"2099-12-31T23:59:59.000Z\"," +
                "\"vendor_id\":\"VND-2026-001\"," +
                "\"vendor_name\":\"Jewel Suite Official Sales\"," +
                "\"vendor_public_key\":\"-----BEGIN PUBLIC KEY-----\\nMCowBQYDK2VwAyEAyBTwG8fHyfS3Y30uGq7Yga++PlBagVqSWiY3wG+xvck=\\n-----END PUBLIC KEY-----\"," +
                "\"version\":1}";

            StringBuilder sbCanon = new StringBuilder();
            sbCanon.Append("{");
            sbCanon.Append("\"business_name\":\"").Append(JsonEscape(bizName)).Append("\",");
            if (!string.IsNullOrEmpty(contact))
            {
                sbCanon.Append("\"contact_person\":\"").Append(JsonEscape(contact)).Append("\",");
            }
            sbCanon.Append("\"customer_id\":\"").Append(JsonEscape(custId)).Append("\",");
            sbCanon.Append("\"edition\":\"ENTERPRISE\",");
            sbCanon.Append("\"format\":\"JEWEL_SUITE_CUSTOMER_LICENSE\",");
            sbCanon.Append("\"hardware_fingerprint\":\"").Append(JsonEscape(hwid)).Append("\",");
            sbCanon.Append("\"issued_at\":\"").Append(validFrom).Append("\",");
            sbCanon.Append("\"license_id\":\"").Append(licenseId).Append("\",");
            sbCanon.Append("\"valid_from\":\"").Append(validFrom).Append("\",");
            sbCanon.Append("\"valid_until\":\"").Append(validUntil).Append("\",");
            sbCanon.Append("\"vendor_certificate\":").Append(vendorCertCanonical).Append(",");
            sbCanon.Append("\"version\":1");
            sbCanon.Append("}");

            string canonicalPayload = sbCanon.ToString();
            byte[] payloadBytes = Encoding.UTF8.GetBytes(canonicalPayload);
            string vendorSignature = Ed25519Signer.SignBase64(Seed32, Pub32, payloadBytes);

            string finalJson = canonicalPayload.Substring(0, canonicalPayload.Length - 1) +
                ",\"vendor_signature\":\"" + vendorSignature + "\"}";

            string receiptText =
                "========================================================================\r\n" +
                "             JEWEL SUITE ERP — OFFICIAL LICENSE RECEIPT\r\n" +
                "========================================================================\r\n" +
                "License ID:          " + licenseId + "\r\n" +
                "Customer ID:         " + custId + "\r\n" +
                "Business Name:       " + bizName + "\r\n" +
                "Authorized Edition:  ENTERPRISE\r\n" +
                "Target Hardware ID:  " + hwid + "\r\n" +
                "Validity Period:     " + validFrom.Substring(0, 10) + " to " + validUntil.Substring(0, 10) + " (" + days + " Days)\r\n" +
                "Signing Authority:   [VND-2026-001] Jewel Suite Official Sales (Ed25519)\r\n" +
                "========================================================================";

            txtReceipt.Text = receiptText;

            using (SaveFileDialog sfd = new SaveFileDialog())
            {
                sfd.Title = "Save Signed Customer License (.jslic)";
                sfd.Filter = "Jewel Suite Customer License (*.jslic)|*.jslic";
                sfd.FileName = "jewel_suite_license_" + custId + "_" + days + "days.jslic";
                if (sfd.ShowDialog(this) == DialogResult.OK)
                {
                    File.WriteAllText(sfd.FileName, finalJson, new UTF8Encoding(false));
                    lblBanner.Text = "✅ Saved signed " + days + "-day license to: " + sfd.FileName;
                    MessageBox.Show(
                        this,
                        "Customer License (.jslic) signed and saved successfully!\n\nFile: " + sfd.FileName + "\nValidity: " + days + " Day(s)\nBound HWID: " + hwid,
                        "License Generated Successfully",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                }
            }
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new VendorGeneratorForm());
        }
    }
}
'@

$cp = New-Object System.CodeDom.Compiler.CompilerParameters
$cp.GenerateExecutable = $true
$cp.OutputAssembly = $outputExe
$cp.CompilerOptions = "/target:winexe /win32icon:`"$iconPath`""
$cp.ReferencedAssemblies.Add("System.dll") | Out-Null
$cp.ReferencedAssemblies.Add("System.Drawing.dll") | Out-Null
$cp.ReferencedAssemblies.Add("System.Numerics.dll") | Out-Null
$cp.ReferencedAssemblies.Add("System.Windows.Forms.dll") | Out-Null

$csharpProvider = New-Object Microsoft.CSharp.CSharpCodeProvider
$compileResults = $csharpProvider.CompileAssemblyFromSource($cp, $csharpSource)

if ($compileResults.Errors.HasErrors) {
    Write-Error "C# Compilation Failed:"
    foreach ($err in $compileResults.Errors) {
        Write-Error $err.ToString()
    }
    exit 1
} else {
    Write-Output "Successfully built 100% Responsive Native Windows Desktop Vendor Generator: $outputExe"
}
