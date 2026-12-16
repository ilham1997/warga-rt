<?php

namespace App\Services;

final class HtmlSanitizer
{
    private const ALLOWED_TAGS = '<p><br><strong><b><em><i><u><s><ul><ol><li><h1><h2><h3><h4><h5><h6><div><span><blockquote><hr><a><table><thead><tbody><tr><th><td>';

    public static function clean(string $html): string
    {
        $html = preg_replace('#<(script|style|iframe|object|embed|form|input|textarea|select|option|link|meta|head|html|body)[^>]*>.*?</\1>#is', '', $html) ?? '';
        $html = strip_tags($html, self::ALLOWED_TAGS);
        $html = preg_replace('/\s+on[a-z]+\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $html) ?? '';
        $html = preg_replace('/(href|src)\s*=\s*(["\']?)\s*javascript:[^"\'>\s]*/i', '$1="#"', $html) ?? '';
        $html = preg_replace('/<(br|hr|img)([^>]*?)\/?>/i', '<$1$2/>', $html) ?? '';

        return trim($html);
    }
}
