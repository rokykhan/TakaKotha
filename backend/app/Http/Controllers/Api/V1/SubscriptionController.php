<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\SubscriptionOrder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SubscriptionController extends Controller
{
    private const CATALOG = [
        [
            'slug' => 'quarterly',
            'name' => '3 Months',
            'name_bn' => '৩ মাস',
            'price' => 90,
            'monthly_text_bn' => 'মাসে মাত্র ৳৩০',
            'badge_bn' => 'সাশ্রয়ী',
            'duration_months' => 3,
        ],
        [
            'slug' => 'yearly',
            'name' => '1 Year',
            'name_bn' => '১ বছর',
            'price' => 290,
            'monthly_text_bn' => 'মাসে মাত্র ৳২৪',
            'badge_bn' => 'জনপ্রিয়',
            'duration_months' => 12,
        ],
        [
            'slug' => 'decade',
            'name' => '10 Years',
            'name_bn' => '১০ বছর',
            'price' => 1490,
            'monthly_text_bn' => 'মাসে মাত্র ৳১২',
            'badge_bn' => 'বেস্ট অফার',
            'duration_months' => 120,
        ],
        [
            'slug' => 'lifetime',
            'name' => 'One Time',
            'name_bn' => 'ওয়ান টাইম',
            'price' => 1990,
            'monthly_text_bn' => 'একবার পেমেন্ট',
            'badge_bn' => null,
            'duration_months' => null,
        ],
    ];

    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        $billingEnabled = (bool) config('features.billing_enabled', false);

        $trialEnds = $user?->trial_ends_at;
        $isTrialActive = $trialEnds && $trialEnds->isFuture();
        $remainingSeconds = $isTrialActive ? max(0, (int) now()->diffInSeconds($trialEnds, false)) : 0;

        return response()->json([
            'billing_enabled' => $billingEnabled,
            'gateways' => ['bkash', 'nagad', 'card', 'bank'],
            'catalog' => self::CATALOG,
            'subscription' => [
                'plan_slug' => $user?->plan_slug ?? 'free',
                'plan_expires_at' => $user?->plan_expires_at?->toISOString(),
                'trial_started' => $trialEnds !== null,
                'trial_ends_at' => $trialEnds?->toISOString(),
                'is_trial_active' => (bool) $isTrialActive,
                'remaining_seconds' => $remainingSeconds,
            ],
        ]);
    }

    public function startTrial(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->trial_ends_at !== null) {
            return response()->json([
                'message' => 'আপনি ইতিমধ্যে আপনার ফ্রি ট্রায়াল ব্যবহার করেছেন।',
            ], 422);
        }

        $user->trial_ends_at = now()->addDays(7);
        $user->plan_slug = 'trial';
        $user->save();

        ActivityLog::create([
            'user_id' => $user->id,
            'action' => '৭ দিনের ফ্রি প্রিমিয়াম ট্রায়াল শুরু হয়েছে',
        ]);

        return response()->json([
            'message' => '৭ দিনের ফ্রি ট্রায়াল শুরু হয়েছে!',
            'trial_ends_at' => $user->trial_ends_at->toISOString(),
            'remaining_seconds' => max(0, (int) now()->diffInSeconds($user->trial_ends_at, false)),
        ]);
    }

    public function checkout(Request $request): JsonResponse
    {
        $data = $request->validate([
            'plan_slug' => ['required', 'string', 'in:quarterly,yearly,decade,lifetime'],
            'gateway' => ['required', 'string', 'in:bkash,nagad,card,bank'],
        ]);

        if (! config('features.billing_enabled', false)) {
            return response()->json([
                'message' => 'অনলাইন পেমেন্ট গেটওয়ে এখনো চালু করা হয়নি (BILLING_ENABLED=false)। লাইভ মার্চেন্ট কী কনফিগার করে আবার চেষ্টা করুন।',
            ], 503);
        }

        $plan = collect(self::CATALOG)->firstWhere('slug', $data['plan_slug']);
        if (! $plan) {
            return response()->json(['message' => 'প্ল্যান পাওয়া যায়নি।'], 404);
        }

        $order = SubscriptionOrder::create([
            'user_id' => $request->user()->id,
            'plan_slug' => $plan['slug'],
            'duration_months' => $plan['duration_months'],
            'amount' => $plan['price'],
            'currency' => 'BDT',
            'gateway' => $data['gateway'],
            'status' => 'pending',
            'transaction_ref' => 'AYB-' . strtoupper(Str::random(10)),
            'meta' => [
                'plan_name_bn' => $plan['name_bn'],
            ],
        ]);

        ActivityLog::create([
            'user_id' => $request->user()->id,
            'action' => "সাবস্ক্রিপশন অর্ডার তৈরি ({$plan['name_bn']} / {$data['gateway']})",
        ]);

        return response()->json([
            'message' => 'অর্ডার তৈরি হয়েছে। পেমেন্ট সম্পন্ন করার জন্য আপনার গেটওয়ে কনফিগারেশন ব্যবহার করুন।',
            'data' => $order,
        ], 201);
    }

    public function orders(Request $request): JsonResponse
    {
        $orders = SubscriptionOrder::where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return response()->json(['data' => $orders]);
    }
}
