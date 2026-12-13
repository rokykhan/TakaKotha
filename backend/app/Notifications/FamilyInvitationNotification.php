<?php

namespace App\Notifications;

use App\Models\Account;
use App\Models\FamilyInvitation;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class FamilyInvitationNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        private readonly Account $account,
        private readonly User $inviter,
        private readonly FamilyInvitation $invitation,
    ) {
        $this->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $frontend = rtrim((string) config('app.frontend_url', config('app.url')), '/');
        $url = "{$frontend}/family?invite=" . urlencode($this->invitation->token);

        return (new MailMessage)
            ->subject("TakaKotha: Invitation to join \"{$this->account->name}\"")
            ->greeting('Hello!')
            ->line("{$this->inviter->name} invited you to join the account \"{$this->account->name}\" as {$this->invitation->role}.")
            ->action('Review Invitation', $url)
            ->line('If you do not have an TakaKotha account yet, register using this email address and then open the link above to accept.')
            ->line('This invitation expires in 7 days. If you did not expect this email, you can ignore it.');
    }
}
