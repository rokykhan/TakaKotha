<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SupportMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupportController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $messages = SupportMessage::where('user_id', $request->user()->id)
            ->orderBy('id')
            ->limit(100)
            ->get();

        return response()->json(['data' => $messages]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'body' => ['required', 'string', 'max:1500'],
        ]);

        $user = $request->user();
        $userMessage = SupportMessage::create([
            'user_id' => $user->id,
            'sender' => 'user',
            'body' => trim($data['body']),
        ]);

        $replyText = $this->generateQoraReply($data['body']);
        $botMessage = SupportMessage::create([
            'user_id' => $user->id,
            'sender' => 'qora',
            'body' => $replyText,
        ]);

        return response()->json([
            'data' => [$userMessage, $botMessage],
        ], 201);
    }

    public function clear(Request $request): JsonResponse
    {
        SupportMessage::where('user_id', $request->user()->id)->delete();

        return response()->json(null, 204);
    }

    private function generateQoraReply(string $input): string
    {
        $q = mb_strtolower($input);

        if (str_contains($q, 'pin') || str_contains($q, 'পিন') || str_contains($q, 'লক')) {
            return 'পিন লক চালু করতে বাম পাশের মেনু থেকে "পিন সেট করুন" পেজে যান। ৪ সংখ্যার পিন সেট করলে API ও অ্যাপ উভয় স্তরে সুরক্ষা চালু থাকবে।';
        }
        if (str_contains($q, 'pdf') || str_contains($q, 'report') || str_contains($q, 'রিপোর্ট')) {
            return 'PDF রিপোর্ট তৈরি করতে "PDF রিপোর্ট" পেজ থেকে দৈনিক, মাসিক, বাৎসরিক বা কাস্টম তারিখ বেছে নিন। "রিপোর্ট কাস্টমাইজ" থেকে লোগো ও স্বাক্ষর যোগ করতে পারবেন।';
        }
        if (str_contains($q, 'wallet') || str_contains($q, 'ওয়ালেট') || str_contains($q, 'transfer') || str_contains($q, 'ট্রান্সফার')) {
            return 'ওয়ালেট পেজে গিয়ে নগদ, ব্যাংক বা bKash/Nagad ওয়ালেট যোগ ও ট্রান্সফার করতে পারবেন। ভিন্ন মুদ্রার ওয়ালেটে ট্রান্সফারে বিনিময় হার দিন।';
        }
        if (str_contains($q, 'sms') || str_contains($q, 'due') || str_contains($q, 'পাবো') || str_contains($q, 'দিবো')) {
            return 'পাবো দিবো পেজে ব্যক্তিভিত্তিক দেনা-পাওনা, আংশিক পরিশোধ ও SMS তাগাদা পাঠাতে পারবেন। প্রোডাকশনে SMS পাঠাতে SMS_DRIVER=http ও গেটওয়ে কী কনফিগার করুন।';
        }
        if (str_contains($q, 'premium') || str_contains($q, 'প্রিমিয়াম') || str_contains($q, 'payment') || str_contains($q, 'bkash') || str_contains($q, 'বিকাশ') || str_contains($q, 'nagad') || str_contains($q, 'নগদ')) {
            return 'প্রিমিয়াম পেজ থেকে আপনি ৭ দিনের ফ্রি ট্রায়াল শুরু করতে পারবেন। অনলাইন পেমেন্ট (bKash, Nagad, Card, Bank) চালু করতে সার্ভারে BILLING_ENABLED=true এবং মার্চেন্ট কী সেট করুন।';
        }
        if (str_contains($q, 'trash') || str_contains($q, 'ট্র্যাশ') || str_contains($q, 'restore') || str_contains($q, 'ফিরিয়ে')) {
            return 'মুছে ফেলা লেনদেন হোম পেজের ⋮ মেনু → "ট্র্যাশ" থেকে পুনরুদ্ধার করতে পারবেন। পুনরুদ্ধার করলে ওয়ালেট ব্যালেন্সও স্বয়ংক্রিয়ভাবে ঠিক হবে।';
        }

        return 'ধন্যবাদ আপনার বার্তার জন্য! আমি Qora, টাকাকথা সাপোর্ট অ্যাসিস্ট্যান্ট। আপনি পিন লক, ওয়ালেট, পাবো-দিবো SMS, PDF রিপোর্ট, ট্র্যাশ বা প্রিমিয়াম সম্পর্কে যেকোনো প্রশ্ন করতে পারেন।';
    }
}
