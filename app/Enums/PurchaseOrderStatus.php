<?php

namespace App\Enums;

enum PurchaseOrderStatus: string
{
    case Draft = 'draft';
    case Sent = 'sent';
    case PartiallyReceived = 'partially_received';
    case Received = 'received';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Brouillon',
            self::Sent => 'Envoyé',
            self::PartiallyReceived => 'Réception partielle',
            self::Received => 'Reçu',
            self::Cancelled => 'Annulé',
        };
    }

    /** Un bon de commande engage la dette fournisseur une fois envoye. */
    public function countsAsDebt(): bool
    {
        return match ($this) {
            self::Sent, self::PartiallyReceived, self::Received => true,
            self::Draft, self::Cancelled => false,
        };
    }
}
