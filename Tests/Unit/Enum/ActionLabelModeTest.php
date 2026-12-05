<?php

declare(strict_types=1);

namespace Webconsulting\VisualEditorEnhancements\Tests\Unit\Enum;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Webconsulting\VisualEditorEnhancements\Enum\ActionLabelMode;

final class ActionLabelModeTest extends TestCase
{
    /**
     * @return iterable<string, array{mixed, ActionLabelMode}>
     */
    public static function storedValueProvider(): iterable
    {
        yield 'balloon' => ['balloon', ActionLabelMode::Balloon];
        yield 'caption' => ['caption', ActionLabelMode::Caption];
        yield 'inline' => ['inline', ActionLabelMode::Inline];
        yield 'stacked' => ['stacked', ActionLabelMode::Stacked];
        yield 'icons (1.6/1.7) means balloon' => ['icons', ActionLabelMode::Balloon];
        yield 'missing' => [null, ActionLabelMode::Balloon];
        yield 'unknown' => ['all', ActionLabelMode::Balloon];
        yield 'wrong case' => ['Inline', ActionLabelMode::Balloon];
        yield 'integer' => [2, ActionLabelMode::Balloon];
        yield 'array' => [['inline'], ActionLabelMode::Balloon];
    }

    #[Test]
    #[DataProvider('storedValueProvider')]
    public function fromUserSettingFallsBackToBalloon(mixed $stored, ActionLabelMode $expected): void
    {
        self::assertSame($expected, ActionLabelMode::fromUserSetting($stored));
    }

    #[Test]
    public function theValuesMatchTheClientModes(): void
    {
        // Shared/action-bar-label-css.js ACTION_LABEL_MODES, same order (User settings item order).
        self::assertSame(['balloon', 'caption', 'inline', 'stacked'], array_map(static fn(ActionLabelMode $mode): string => $mode->value, ActionLabelMode::cases()));
    }
}
