@php
    $fr = ($fr ?? true) === true;
    $T = fn ($a, $b) => $fr ? $a : $b;
    $s = (array) ($seller ?? []);
    $supplier = $po->supplier;
    $items = $po->items->sortBy('id')->values();
    $hasReceived = $items->sum('quantity_received') > 0;
    $money = fn ($n) => number_format((int) $n, 0, ',', "\u{00A0}")."\u{00A0}FCFA";
    $statusLabel = $fr ? $po->status->label() : match ($po->status->value) {
        'draft' => 'Draft',
        'sent' => 'Sent',
        'partially_received' => 'Partially received',
        'received' => 'Received',
        'cancelled' => 'Cancelled',
        default => $po->status->label(),
    };
    $brand = '#3a7ca5';
    $accent = '#e8a13a';
    $sellerLines = array_filter([
        $s['address'] ?? null,
        ! empty($s['phone']) ? $T('Tél : ', 'Phone: ').$s['phone'] : null,
        $s['email'] ?? null,
        ! empty($s['opening_hours']) ? $s['opening_hours'] : null,
        ! empty($s['ninea']) ? 'NINEA : '.$s['ninea'] : null,
        ! empty($s['rccm']) ? 'RCCM : '.$s['rccm'] : null,
    ]);
    $supplierLines = array_filter([
        $supplier?->contact_name ? $T('Contact : ', 'Contact: ').$supplier->contact_name : null,
        $supplier?->phone ? $T('Tél : ', 'Phone: ').$supplier->phone : null,
        $supplier?->email,
        collect([$supplier?->address, collect([$supplier?->city, $supplier?->country])->filter()->implode(', ')])->filter()->implode(' — ') ?: null,
    ]);
    $deliverLines = array_filter([
        $s['address'] ?? null,
        ! empty($s['phone']) ? $T('Tél : ', 'Phone: ').$s['phone'] : null,
        $s['email'] ?? null,
    ]);
    $legal = implode(' - ', array_filter([
        $s['name'] ?? null,
        ! empty($s['ninea']) ? 'NINEA '.$s['ninea'] : null,
        ! empty($s['rccm']) ? 'RCCM '.$s['rccm'] : null,
    ]));
@endphp
<!DOCTYPE html>
<html lang="{{ $fr ? 'fr' : 'en' }}">
<head>
<meta charset="utf-8">
<title>{{ $po->reference }}</title>
<style>
    @page { margin: 0; }
    body { font-family: 'DejaVu Sans', sans-serif; font-size: 10.5px; color: #1f2430; margin: 0; }
    table { border-collapse: collapse; width: 100%; }
    .bar { background: {{ $accent }}; height: 8px; }
    .wrap { padding: 24px 40px 0 40px; }
    .muted { color: #6b7280; }
    .brand { font-size: 17px; font-weight: bold; color: {{ $brand }}; }
    .title { font-size: 24px; font-weight: bold; color: {{ $brand }}; text-align: right; letter-spacing: 1px; }
    .num { text-align: right; font-size: 12px; font-weight: bold; }
    .status { display: inline-block; margin-top: 6px; padding: 2px 10px; border: 1px solid #d1d5db; border-radius: 999px; font-size: 9px; font-weight: bold; text-transform: uppercase; letter-spacing: .5px; color: #4b5563; }
    .stamp-cancel { border: 2px solid #dc2626; color: #dc2626; font-weight: bold; font-size: 13px; padding: 3px 10px; text-align: center; }
    .stamp-draft { border: 2px solid #6b7280; color: #4b5563; font-weight: bold; font-size: 13px; padding: 3px 10px; text-align: center; }
    .box { border: 1px solid #e5e7eb; background: #f8f9fc; padding: 10px 12px; }
    .label { font-size: 8.5px; text-transform: uppercase; letter-spacing: 1px; color: #6b7280; font-weight: bold; margin-bottom: 5px; }
    .meta { margin-top: 18px; width: 100%; }
    .meta td { width: 25%; padding: 8px 10px; background: #f1f5f9; border: 1px solid #e5e7eb; }
    .meta .k { font-size: 8.5px; text-transform: uppercase; letter-spacing: .5px; color: #6b7280; }
    .meta .v { font-size: 11px; font-weight: bold; }
    .items { margin-top: 20px; }
    .items th { background: {{ $brand }}; color: #fff; font-size: 9px; text-transform: uppercase; letter-spacing: .5px; padding: 8px 9px; text-align: left; }
    .items th.r, .items td.r { text-align: right; }
    .items th.c, .items td.c { text-align: center; }
    .items td { padding: 8px 9px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
    .items tr { page-break-inside: avoid; }
    .total td { padding: 6px 10px; }
    .grand td { background: {{ $brand }}; color: #fff; font-size: 13px; font-weight: bold; padding: 9px 10px; }
    .notes { margin-top: 16px; border: 1px solid #e5e7eb; padding: 10px 12px; }
    .sig { margin-top: 34px; width: 100%; }
    .sig td { width: 50%; vertical-align: top; padding: 0 8px; }
    .sig .inner { border: 1px solid #e5e7eb; padding: 10px 12px; height: 92px; }
    .sig .t { font-size: 9px; font-weight: bold; text-transform: uppercase; letter-spacing: .5px; color: {{ $brand }}; }
    .sig .line { border-bottom: 1px solid #d1d5db; margin-top: 26px; padding-bottom: 2px; font-size: 8.5px; color: #6b7280; }
    .foot { position: fixed; bottom: 0; left: 0; right: 0; padding: 0 40px 16px 40px; font-size: 8.5px; color: #6b7280; text-align: center; }
    .foot .line { border-top: 1px solid #e5e7eb; padding-top: 8px; }
</style>
</head>
<body>
<div class="bar"></div>
<div class="wrap">
    <table role="presentation">
        <tr>
            <td style="width:55%; vertical-align:top;">
                @if ($logo)<img src="{{ $logo }}" alt="{{ $s['name'] ?? '' }}" style="height:52px; margin-bottom:6px;"><br>@endif
                <span class="brand">{{ $s['name'] ?? '' }}</span><br>
                @foreach ($sellerLines as $line)<span class="muted">{{ $line }}</span><br>@endforeach
            </td>
            <td style="width:45%; vertical-align:top;">
                <div class="title">{{ $T('BON DE COMMANDE', 'PURCHASE ORDER') }}</div>
                <div class="num">{{ $po->reference }}</div>
                <div class="r muted" style="margin-top:4px;">{{ $T('Émis le ', 'Issued on ') }}{{ $po->order_date?->format('d/m/Y') }}</div>
                <div>
                    <span class="status">{{ $statusLabel }}</span>
                    @if ($po->status->value === 'cancelled')<div style="margin-top:6px;"><span class="stamp-cancel">{{ $T('ANNULÉ', 'CANCELLED') }}</span></div>@endif
                    @if ($po->status->value === 'draft')<div style="margin-top:6px;"><span class="stamp-draft">{{ $T('BROUILLON', 'DRAFT') }}</span></div>@endif
                </div>
            </td>
        </tr>
    </table>

    <table class="meta" role="presentation">
        <tr>
            <td><div class="k">{{ $T('Livraison prévue', 'Expected delivery') }}</div><div class="v">{{ $po->expected_date?->format('d/m/Y') ?: '—' }}</div></td>
            <td><div class="k">{{ $T('Établi par', 'Prepared by') }}</div><div class="v">{{ $po->creator?->name ?: '—' }}</div></td>
            <td><div class="k">{{ $T('Articles', 'Items') }}</div><div class="v">{{ $items->count() }} · {{ $items->sum('quantity_ordered') }} {{ $T('unités', 'units') }}</div></td>
            <td><div class="k">{{ $T('Créé le', 'Created on') }}</div><div class="v">{{ $po->created_at?->format('d/m/Y') }}</div></td>
        </tr>
    </table>

    <table style="margin-top:16px;" role="presentation">
        <tr>
            <td style="width:50%; padding-right:8px; vertical-align:top;">
                <div class="box">
                    <div class="label">{{ $T('Fournisseur', 'Supplier') }}</div>
                    <strong style="font-size:12px;">{{ $supplier?->name ?: '—' }}</strong><br>
                    @foreach ($supplierLines as $line)<span class="muted">{{ $line }}</span><br>@endforeach
                </div>
            </td>
            <td style="width:50%; vertical-align:top;">
                <div class="box">
                    <div class="label">{{ $T('Livrer à', 'Deliver to') }}</div>
                    <strong style="font-size:12px;">{{ $s['name'] ?? '' }}</strong><br>
                    @foreach ($deliverLines as $line)<span class="muted">{{ $line }}</span><br>@endforeach
                </div>
            </td>
        </tr>
    </table>

    <table class="items">
        <thead>
            <tr>
                <th style="width:26px;">#</th>
                <th>{{ $T('Désignation', 'Description') }}</th>
                <th class="c" style="width:44px;">{{ $T('Qté', 'Qty') }}</th>
                @if ($hasReceived)<th class="c" style="width:44px;">{{ $T('Reçu', 'Rec\'d') }}</th><th class="c" style="width:44px;">{{ $T('Reste', 'Left') }}</th>@endif
                <th class="r" style="width:80px;">{{ $T('Prix unitaire', 'Unit price') }}</th>
                <th class="r" style="width:90px;">{{ $T('Total', 'Total') }}</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($items as $i => $line)
                <tr>
                    <td class="muted">{{ $i + 1 }}</td>
                    <td>
                        <strong>{{ $line->product_name ?: ($T('Produit', 'Product').' #'.$line->product_id) }}</strong>
                        @if ($line->supplier_sku)<br><span class="muted" style="font-size:9px;">{{ $T('Réf. ', 'Ref. ') }}{{ $line->supplier_sku }}</span>@endif
                    </td>
                    <td class="c"><strong>{{ $line->quantity_ordered }}</strong></td>
                    @if ($hasReceived)<td class="c">{{ $line->quantity_received }}</td><td class="c">{{ $line->remaining() }}</td>@endif
                    <td class="r">{{ $line->unit_cost === null ? '—' : $money($line->unit_cost) }}</td>
                    <td class="r"><strong>{{ $money($line->quantity_ordered * (int) ($line->unit_cost ?? 0)) }}</strong></td>
                </tr>
            @empty
                <tr><td colspan="{{ $hasReceived ? 7 : 5 }}" class="c muted" style="padding:14px;">{{ $T('Aucune ligne.', 'No lines.') }}</td></tr>
            @endforelse
        </tbody>
    </table>

    <table style="margin-top:8px;" role="presentation">
        <tr>
            <td style="width:55%;"></td>
            <td style="width:45%;">
                <table class="total" role="presentation">
                    <tr><td class="muted">{{ $T('Sous-total HT', 'Subtotal excl. VAT') }}</td><td class="r">{{ $money($items->sum(fn ($l) => $l->quantity_ordered * (int) ($l->unit_cost ?? 0))) }}</td></tr>
                    <tr><td class="muted">{{ $T('Livraison / autres', 'Shipping / other') }}</td><td class="r">—</td></tr>
                </table>
                <table role="presentation"><tr class="grand"><td>{{ $T('TOTAL', 'TOTAL') }}</td><td class="r">{{ $money($po->total_amount) }}</td></tr></table>
            </td>
        </tr>
    </table>

    @if ($po->notes)
        <div class="notes">
            <div class="label">{{ $T('Notes', 'Notes') }}</div>
            <div style="white-space: pre-line;">{{ $po->notes }}</div>
        </div>
    @endif

    <table class="sig" role="presentation">
        <tr>
            <td><div class="inner"><div class="t">{{ $T('Établi par', 'Prepared by') }}</div><div class="line">{{ $T('Nom', 'Name') }}</div><div class="line" style="margin-top:12px;">{{ $T('Date', 'Date') }}</div><div class="line" style="margin-top:12px; height:34px;">{{ $T('Signature', 'Signature') }}</div></div></td>
            <td><div class="inner"><div class="t">{{ $T('Bon pour accord (fournisseur)', 'Approved by (supplier)') }}</div><div class="line">{{ $T('Nom', 'Name') }}</div><div class="line" style="margin-top:12px;">{{ $T('Date', 'Date') }}</div><div class="line" style="margin-top:12px; height:34px;">{{ $T('Signature et cachet', 'Signature and stamp') }}</div></div></td>
        </tr>
    </table>
</div>

<div class="foot">
    <div class="line">
        {{ ! empty($s['footer']) ? $s['footer'] : $T('Merci de confirmer la disponibilité et le délai de livraison.', 'Please confirm availability and delivery time.') }}<br>
        {{ $legal }}
    </div>
</div>
</body>
</html>
