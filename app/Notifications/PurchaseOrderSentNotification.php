<?php

namespace App\Notifications;

use App\Models\PurchaseOrder;
use App\Services\PurchaseOrderPdf;
use App\Services\ShopSettings;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** E-mail au fournisseur avec le bon de commande en PDF. Envoye quand le bon passe a "envoye". */
class PurchaseOrderSentNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /** @return list<int> */
    public function backoff(): array
    {
        return [60, 300];
    }

    public function __construct(
        public readonly PurchaseOrder $purchaseOrder,
        public readonly string $lang = 'fr',
    ) {
        $this->locale($lang);
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $po = $this->purchaseOrder->loadMissing(['supplier', 'creator', 'items.product']);
        $fr = $this->lang !== 'en';
        $T = fn (string $a, string $b) => $fr ? $a : $b;

        $company = trim((string) (app(ShopSettings::class)->seller()['name'] ?? '')) ?: 'BETCC';
        $contact = trim((string) ($po->supplier?->contact_name ?? ''));
        $items = $po->items->sortBy('id')->values();
        $units = $items->sum('quantity_ordered');
        $money = number_format((int) $po->total_amount, 0, ',', ' ').' FCFA';

        $mail = (new MailMessage)
            ->subject($T('Bon de commande ', 'Purchase order ').$po->reference.' — '.$company)
            ->greeting($T('Bonjour', 'Hello').($contact !== '' ? ' '.$contact : '').',')
            ->line($T('Veuillez trouver ci-joint notre bon de commande ', 'Please find attached our purchase order ').'**'.$po->reference.'**')
            ->line($T('Référence : ', 'Reference: ').'**'.$po->reference.'**')
            ->line($T('Date : ', 'Date: ').($po->order_date?->format('d/m/Y') ?? '—'));

        if ($po->expected_date) {
            $mail->line($T('Livraison prévue : ', 'Expected delivery: ').$po->expected_date->format('d/m/Y'));
        }

        $mail->line($T('Articles : ', 'Items: ').$items->count().' · '.$units.' '.$T('unité(s)', 'unit(s)'))
            ->line($T('Montant total : ', 'Total amount: ').'**'.$money.'**')
            ->line($T('Le bon de commande est joint en PDF. Merci de confirmer la disponibilité et le délai de livraison.', 'The purchase order is attached as a PDF. Please confirm availability and delivery time.'));

        if ($po->notes) {
            $mail->line($T('Note : ', 'Note: ').$po->notes);
        }

        try {
            $pdfs = app(PurchaseOrderPdf::class);
            $mail->attachData(
                $pdfs->output($po, $this->lang),
                $pdfs->filename($po),
                ['mime' => 'application/pdf'],
            );
            $mail->line($T('Pièce jointe : ', 'Attachment: ').$pdfs->filename($po));
        } catch (\Throwable $e) {
            report($e); // un echec de PDF ne doit jamais bloquer l'e-mail
        }

        return $mail->line($T('Merci pour votre retour.', 'Thank you for your reply.'));
    }
}
