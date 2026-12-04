<?php

namespace App\Services;

use App\Models\PurchaseOrder;
use Barryvdh\DomPDF\Facade\Pdf;

class PurchaseOrderPdf
{
    public function output(PurchaseOrder $po, string $lang = 'fr'): string
    {
        $seller = app(ShopSettings::class)->seller();

        $logoPath = public_path('brand/logo-betcc.png');
        $logo = is_file($logoPath) ? 'data:image/png;base64,'.base64_encode(file_get_contents($logoPath)) : null;

        return Pdf::loadView('purchase-orders.document', [
            'po' => $po,
            'seller' => $seller,
            'logo' => $logo,
            'fr' => $lang !== 'en',
        ])->setPaper('a4')->output();
    }

    public function filename(PurchaseOrder $po): string
    {
        $name = \Illuminate\Support\Str::of(\Illuminate\Support\Str::ascii((string) ($po->supplier?->name ?? '')))
            ->replaceMatches('/[^A-Za-z0-9]+/', '-')
            ->trim('-')
            ->limit(30, '')
            ->trim('-')
            ->toString();

        return $po->reference.($name !== '' ? '_'.$name : '').'.pdf';
    }
}
