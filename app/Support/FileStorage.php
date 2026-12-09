<?php

namespace App\Support;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Point d'entree unique pour le stockage de fichiers.
 *
 * - Contenus publics (images produits, pages, formations) : disque "r2_public"
 *   (bucket unix-public, URL publique via R2_PUBLIC_URL) avec repli sur "public".
 * - Documents sensibles (justificatifs de paiement, certificats, fichiers
 *   d'import) : disque "r2" (bucket unix-private) avec repli sur "local".
 *
 * Sans variables R2, tout continue de fonctionner en local (public/local).
 */
final class FileStorage
{
    /** Le bucket public R2 est-il completement configure (cle + bucket + endpoint) ? */
    public static function isPublicConfigured(): bool
    {
        $disk = (array) config('filesystems.disks.r2_public', []);

        return self::filled($disk['key'] ?? null)
            && self::filled($disk['secret'] ?? null)
            && self::filled($disk['bucket'] ?? null)
            && self::filled($disk['endpoint'] ?? null);
    }

    /** Le bucket prive R2 est-il completement configure ? */
    public static function isPrivateConfigured(): bool
    {
        $disk = (array) config('filesystems.disks.r2', []);

        return self::filled($disk['key'] ?? null)
            && self::filled($disk['secret'] ?? null)
            && self::filled($disk['bucket'] ?? null)
            && self::filled($disk['endpoint'] ?? null);
    }

    /**
     * Disque des contenus publics.
     * Priorite : r2_public > r2 (ancienne config a bucket unique) > public.
     */
    public static function publicDiskName(): string
    {
        if (self::isPublicConfigured()) {
            return 'r2_public';
        }

        // Compat : FILESYSTEM_DISK=r2 avec un seul bucket pour tout.
        if ((string) config('filesystems.default', 'public') === 'r2' && self::isPrivateConfigured()) {
            return 'r2';
        }

        return 'public';
    }

    /** Disque des documents sensibles : r2 si configure, sinon local. */
    public static function privateDiskName(): string
    {
        return self::isPrivateConfigured() ? 'r2' : 'local';
    }

    public static function publicDisk(): Filesystem
    {
        return Storage::disk(self::publicDiskName());
    }

    public static function privateDisk(): Filesystem
    {
        return Storage::disk(self::privateDiskName());
    }

    /** Stocke un fichier public et renvoie son chemin relatif. */
    public static function storePublic(UploadedFile $file, string $dir): string
    {
        return (string) $file->store($dir, ['disk' => self::publicDiskName()]);
    }

    /** Stocke un fichier sensible et renvoie son chemin relatif. */
    public static function storePrivate(UploadedFile $file, string $dir): string
    {
        return (string) $file->store($dir, ['disk' => self::privateDiskName()]);
    }

    /**
     * URL d'un contenu public.
     * - Disque avec URL configuree (ex. R2_PUBLIC_URL = https://cdn.domaine.com) : URL directe.
     * - Disque local/public : url() standard (/storage/...).
     * - Bucket S3 sans domaine public : URL signee temporaire (24 h), jamais d'erreur.
     */
    public static function publicUrl(string $path, ?string $disk = null): ?string
    {
        $diskName = $disk ?: self::publicDiskName();
        $fs = Storage::disk($diskName);
        $cfg = (array) config("filesystems.disks.$diskName", []);

        if (($cfg['driver'] ?? null) === 's3' && self::blank($cfg['url'] ?? null)) {
            try {
                return $fs->temporaryUrl($path, now()->addHours(24));
            } catch (Throwable $e) {
                report($e);

                return null;
            }
        }

        try {
            return $fs->url($path);
        } catch (Throwable $e) {
            report($e);

            return null;
        }
    }

    /**
     * URL signee temporaire pour un document prive (S3 uniquement).
     * Renvoie null sur disque local : dans ce cas on streame le fichier via l'API
     * (reponse authentifiee), ce qui evite toute URL publique.
     */
    public static function privateTemporaryUrl(string $path, int $minutes = 10): ?string
    {
        $diskName = self::privateDiskName();
        $cfg = (array) config("filesystems.disks.$diskName", []);

        if (($cfg['driver'] ?? null) !== 's3') {
            return null;
        }

        try {
            return Storage::disk($diskName)->temporaryUrl($path, now()->addMinutes($minutes));
        } catch (Throwable $e) {
            report($e);

            return null;
        }
    }

    /** Supprime un contenu public (disque explicite ou disque public courant + repli "public"). */
    public static function deletePublic(?string $path, ?string $disk = null): void
    {
        if (! is_string($path) || $path === '') {
            return;
        }

        foreach (array_unique([$disk ?: self::publicDiskName(), 'public']) as $name) {
            try {
                Storage::disk($name)->delete($path);
            } catch (Throwable) {
                // disque indisponible : on ignore
            }
        }
    }

    /** Supprime un document prive (disque prive courant + repli "local" pour les anciens fichiers). */
    public static function deletePrivate(?string $path): void
    {
        if (! is_string($path) || $path === '') {
            return;
        }

        foreach (array_unique([self::privateDiskName(), 'local']) as $name) {
            try {
                Storage::disk($name)->delete($path);
            } catch (Throwable) {
                // disque indisponible : on ignore
            }
        }
    }

    private static function filled(mixed $value): bool
    {
        return is_string($value) && trim($value) !== '';
    }

    private static function blank(mixed $value): bool
    {
        return ! self::filled($value);
    }
}
