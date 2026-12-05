<?php

declare(strict_types=1);

namespace Webconsulting\VisualEditorEnhancements\Enum;

/**
 * How the buttons of a content element's action bar show their names, chosen
 * per backend user (User settings > Visual editor > Action bar labels, stored
 * as be_users.uc tx_visualeditor_actionLabels). The backing value is what the
 * edit frame receives as `actionLabelMode`; the label stylesheet for each
 * mode is built by Shared/action-bar-label-css.js.
 */
enum ActionLabelMode: string
{
    /** Icons only; the pointed or focused button's name in a text balloon above or below it (default since 1.8.0). */
    case Balloon = 'balloon';
    /** The pointed, focused or clicked button's name in a reserved row below the bar. */
    case Caption = 'caption';
    /** Every button's name beside its icon while the bar is shown. */
    case Inline = 'inline';
    /** Every button's name under its icon while the bar is shown. */
    case Stacked = 'stacked';

    /**
     * A missing or unknown user setting means the default. `icons` (1.6/1.7:
     * icons with native tooltips) is read as Balloon: the balloon replaces
     * the native tooltip.
     */
    public static function fromUserSetting(mixed $value): self
    {
        if ($value === 'icons') {
            return self::Balloon;
        }
        return is_string($value) ? (self::tryFrom($value) ?? self::Balloon) : self::Balloon;
    }
}
