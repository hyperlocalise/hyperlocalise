# The SDK sets released strings on AndroidX and Material views by method name.
-keepclassmembers class * extends android.view.View {
    public void setText(java.lang.CharSequence);
    public void setHint(java.lang.CharSequence);
    public void setTitle(java.lang.CharSequence);
    public void setSubtitle(java.lang.CharSequence);
    public void setTextOn(java.lang.CharSequence);
    public void setTextOff(java.lang.CharSequence);
    public void setHelperText(java.lang.CharSequence);
    public void setPlaceholderText(java.lang.CharSequence);
    public void setPrefixText(java.lang.CharSequence);
    public void setSuffixText(java.lang.CharSequence);
    public void setQueryHint(java.lang.CharSequence);
}
