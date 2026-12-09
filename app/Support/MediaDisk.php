<?php

namespace App\Support;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

final class MediaDisk
{
    /** Disque des images envoyees depuis l'admin : r2_public si configure, sinon "public" (voir FileStorage). */
    public static function name(): string
    {
        return FileStorage::publicDiskName();
    }

    public static function disk(): Filesystem
    {
        return Storage::disk(self::name());
    }
}
