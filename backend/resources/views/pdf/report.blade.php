<!doctype html>
<html lang="{{ $settings->report_locale ?? 'bn' }}">
<head>
  <meta charset="utf-8" />
  <style>
    @if(!empty($fontRegularDataUri))
    @font-face {
      font-family: "TakaKotha Bengali";
      src: url("{{ $fontRegularDataUri }}") format("truetype");
      font-weight: 400;
      font-style: normal;
      font-display: block;
    }
    @endif
    @if(!empty($fontBoldDataUri))
    @font-face {
      font-family: "TakaKotha Bengali";
      src: url("{{ $fontBoldDataUri }}") format("truetype");
      font-weight: 700;
      font-style: normal;
      font-display: block;
    }
    @endif
    body {
      font-family: "TakaKotha Bengali", "Noto Sans Bengali", "DejaVu Sans", sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 20px;
      font-size: 12px;
      line-height: 1.5;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0d9488;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand { display: flex; gap: 12px; align-items: center; }
    .logo { max-height: 48px; max-width: 120px; object-fit: contain; }
    .badge-logo {
      width: 44px; height: 44px; border-radius: 10px;
      background: #0d9488; color: #fff; font-weight: 700; font-size: 20px;
      display: flex; align-items: center; justify-content: center;
    }
    h1 { margin: 0; font-size: 18px; }
    .sub { margin: 2px 0 0; color: #64748b; font-size: 11px; }
    .meta { text-align: right; color: #475569; font-size: 11px; }
    .summary {
      display: flex; gap: 12px; margin-bottom: 16px;
    }
    .card {
      flex: 1; background: #f8fafc; border: 1px solid #e2e8f0;
      border-radius: 8px; padding: 10px 12px;
    }
    .card .label { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .card .val { font-size: 15px; font-weight: 700; margin-top: 2px; }
    .inc { color: #059669; }
    .exp { color: #e11d48; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th {
      text-align: left; padding: 8px 6px; font-size: 10px;
      color: #475569; border-bottom: 1px solid #cbd5e1;
      text-transform: uppercase; background: #f1f5f9;
    }
    td { padding: 7px 6px; border-bottom: 1px solid #e2e8f0; }
    .right { text-align: right; }
    .footer {
      margin-top: 32px; padding-top: 12px; border-top: 1px solid #cbd5e1;
      display: flex; justify-content: space-between; align-items: flex-end; font-size: 11px;
    }
    .sig { text-align: center; min-width: 150px; }
    .sig img { max-height: 40px; display: block; margin: 0 auto 4px; }
    .sig-line { border-top: 1px solid #334155; padding-top: 4px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      @if($logoDataUri)
        <img class="logo" src="{{ $logoDataUri }}" alt="Logo" />
      @else
        <div class="badge-logo">{{ $symbol }}</div>
      @endif
      <div>
        <h1>{{ $settings->company_name ?: $account->name }}</h1>
        <p class="sub">{{ $settings->subtitle ?: 'Income & Expense Statement' }}</p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Period:</strong> {{ $dateFrom }} → {{ $dateTo }}</div>
      @if($settings->phone)<div>{{ $settings->phone }}</div>@endif
      @if($settings->email)<div>{{ $settings->email }}</div>@endif
    </div>
  </div>

  <div class="summary">
    <div class="card">
      <div class="label">মোট আয় (Total Income)</div>
      <div class="val inc">{{ $symbol }}{{ number_format((float)$totalIncome, 2) }}</div>
    </div>
    <div class="card">
      <div class="label">মোট ব্যয় (Total Expense)</div>
      <div class="val exp">{{ $symbol }}{{ number_format((float)$totalExpense, 2) }}</div>
    </div>
    <div class="card">
      <div class="label">মোট ব্যালেন্স (Net Balance)</div>
      <div class="val">{{ $symbol }}{{ number_format((float)$netBalance, 2) }}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>DATE</th>
        <th>DESCRIPTION</th>
        <th>CATEGORY</th>
        <th class="right">AMOUNT</th>
      </tr>
    </thead>
    <tbody>
      @forelse($rows as $tx)
        <tr>
          <td>{{ $tx->occurred_at?->format('Y-m-d') }}</td>
          <td>{{ $tx->description ?: '—' }}</td>
          <td>{{ $tx->category?->name_bn ?: ($tx->category?->name ?: ($tx->type === 'income' ? 'আয়' : 'ব্যয়')) }}</td>
          <td class="right {{ $tx->type === 'income' ? 'inc' : 'exp' }}">
            {{ $tx->type === 'income' ? '+' : '-' }}{{ $symbol }}{{ number_format((float)$tx->base_amount, 2) }}
          </td>
        </tr>
      @empty
        <tr>
          <td colspan="4" style="text-align:center;color:#64748b;padding:18px;">
            নির্বাচিত সময়ে কোনো লেনদেন পাওয়া যায়নি।
          </td>
        </tr>
      @endforelse
    </tbody>
  </table>

  <div class="footer">
    <div>{{ $settings->address ?: '' }}</div>
    <div class="sig">
      @if($signatureDataUri)
        <img src="{{ $signatureDataUri }}" alt="Signature" />
      @endif
      <div class="sig-line">{{ $settings->signer_name ?: 'Authorized Signatory' }}</div>
      @if($settings->signer_designation)<div style="color:#64748b;font-size:10px;">{{ $settings->signer_designation }}</div>@endif
    </div>
  </div>
</body>
</html>
