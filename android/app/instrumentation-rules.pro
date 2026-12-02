# The runner and ActivityScenario share AndroidX/Kotlin with the app. App-only
# R8 cannot see their references and otherwise removes classes (Trace, LazyKt)
# that AGP excludes from the test APK as duplicates. Test builds retain these
# shared test runtimes; production release uses none of these keep rules.
-keep class androidx.** { *; }
-keep class kotlin.** { *; }
-keep class kotlinx.coroutines.** { *; }
